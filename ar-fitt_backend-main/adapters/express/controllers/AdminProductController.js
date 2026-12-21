import { cleanProductImage, ProductImageCleanupError } from "../../../infra/utils/cleanProductImage.js";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import Joi from "joi";
import { hashPassword } from "../../../middleware/crypto/passwordHashing.js";
import { v4 as uuidv4 } from "uuid";
import { mountExpressController } from "../../hono/expressCompat.js";
import { CommonConstants } from "../../../infra/utils/common/Constants.js";

const ALLOWED_IMAGE_EXTENSIONS = /^\.(jpeg|jpg|png|webp)$/i;
const ALLOWED_IMAGE_TYPES = /^image\/(jpeg|png|webp)$/i;
const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024; // 5MB, matches the old multer limit

const STORE_FIELDS = { id: true, name: true, website: true };
const hashInventoryKey = key => createHash("sha256").update(key).digest("hex");

const PRODUCT_INCLUDE = {
  category: {
    select: {
      id: true,
      name: true,
      description: true,
      type: true,
    },
  },
  store: { select: STORE_FIELDS },
  colors: true,
  sizes: true,
  // Deliberately NOT including the `images` relation (inventory_item_image,
  // a raw-Bytes column) here: it's legacy/vestigial demo data unrelated to
  // the live upload flow (which stores files via imageUrls instead), and
  // JSON-serializing that much binary data can throw "RangeError: Invalid
  // string length" once there's enough seeded image data.
  imageUrls: true,
};

const stockSchema = Joi.object({
  storeId: Joi.string().trim().max(100).allow(null),
  sku: Joi.string().trim().max(120).allow(null),
  quantity: Joi.number().integer().min(0).max(2147483647),
});

const importSchema = Joi.object({
  category: Joi.string().trim().max(150),
  imageUrl: Joi.string().trim().uri({ scheme: ["http", "https"] }).max(2048),
  sku: Joi.string().trim().max(120).required(),
  name: Joi.string().trim().max(250).required(),
  brand: Joi.string().trim().max(250).required(),
  price: Joi.string().trim().pattern(/^\d{1,12}(\.\d{1,2})?$/).required(),
  currency: Joi.string().trim().uppercase().length(3).pattern(/^[A-Z]+$/).required(),
  quantity: Joi.number().integer().min(0).max(2147483647).required(),
});

function readStock(body) {
  const { storeId, sku, quantity } = body;
  const { error, value } = stockSchema.validate({ storeId, sku, quantity });
  if (error) throw error;
  return { store_id: value.storeId, sku: value.sku, quantity: value.quantity };
}

function sendInventoryError(res, error) {
  if (error.code === "P2002") return res.status(409).json({ message: "This SKU already exists in the selected store." });
  if (error.code === "P2003") return res.status(409).json({ message: "The record is in use, or a selected store or category no longer exists." });
  if (error.code === "P2025") return res.status(404).json({ message: "Record not found." });
  if (error.isJoi) return res.status(400).json({ message: error.message });
  console.error("Admin inventory operation failed:", error);
  return res.status(500).json({ message: "Inventory operation failed." });
}

function fileExtension(filename) {
  const idx = filename.lastIndexOf(".");
  return idx === -1 ? "" : filename.slice(idx).toLowerCase();
}

export class AdminProductController {
  constructor(prisma, adminAuthMiddleware, productImagesBucket, openAIKey) {
    this.prisma = prisma;
    this.adminAuthMiddleware = adminAuthMiddleware;
    this.productImagesBucket = productImagesBucket;
    this.openAIKey = openAIKey;
  }

  // Get all products with category information
  async getAllProducts(req, res) {
    res.set("Cache-Control", "no-store");
    try {
      // Load the related records on one database connection.
      const products = await this.prisma.$transaction(tx => tx.inventory_item.findMany({
        include: PRODUCT_INCLUDE,
        orderBy: {
          id: "asc",
        },
      }));

      res.status(200).json({
        status: CommonConstants.SUCCESS_STATUS,
        data: products,
        message: "Products retrieved successfully",
      });
    } catch (error) {
      console.error("Error fetching products:", error);
      res.status(500).json({
        status: CommonConstants.FAILURE_STATUS,
        message: "Internal server error",
      });
    }
  }

  // Get product by ID
  async getProductById(req, res) {
    try {
      const { id } = req.params;
      const product = await this.prisma.$transaction(tx => tx.inventory_item.findUnique({
        where: { id },
        include: PRODUCT_INCLUDE,
      }));

      if (!product) {
        return res.status(404).json({
          status: CommonConstants.FAILURE_STATUS,
          message: "Product not found",
        });
      }

      res.status(200).json({
        status: CommonConstants.SUCCESS_STATUS,
        data: product,
        message: "Product retrieved successfully",
      });
    } catch (error) {
      console.error("Error fetching product:", error);
      res.status(500).json({
        status: CommonConstants.FAILURE_STATUS,
        message: "Internal server error",
      });
    }
  }

  async listStores(req, res) {
    res.set("Cache-Control", "no-store");
    try {
      const stores = await this.prisma.store.findMany({
        select: { ...STORE_FIELDS, inventory_key_hash: true, login_email: true, _count: { select: { items: true, customers: true } } },
        orderBy: { name: "asc" },
      });
      const data = stores.map(({ inventory_key_hash, login_email, ...store }) => ({
        ...store, hasInventoryKey: !!inventory_key_hash, loginEmail: login_email,
      }));
      res.status(200).json({ data });
    } catch (error) {
      sendInventoryError(res, error);
    }
  }

  async saveStore(req, res) {
    try {
      const { loginEmail, password, disableLogin, ...data } = Joi.attempt(req.body, Joi.object({
        name: Joi.string().trim().max(150).required(),
        website: Joi.string().trim().uri({ scheme: ["http", "https"] }).max(2048).allow(null),
        loginEmail: Joi.string().trim().lowercase().email({ tlds: { allow: false } }).max(254),
        password: Joi.string().min(12).max(128),
        disableLogin: Joi.boolean(),
      }).and("loginEmail", "password").oxor("disableLogin", "password"));

      if (password) {
        data.login_email = loginEmail;
        data.login_password_hash = await hashPassword(password);
        data.login_version = uuidv4();
      } else if (disableLogin) {
        data.login_email = null;
        data.login_password_hash = null;
        data.login_version = null;
      }
      const store = req.params.id
        ? await this.prisma.store.update({ where: { id: req.params.id }, data, select: STORE_FIELDS })
        : await this.prisma.store.create({ data, select: STORE_FIELDS });
      res.status(req.params.id ? 200 : 201).json({ data: store });
    } catch (error) {
      if (error.code === "P2002") return res.status(409).json({ message: "This email is already used for a store login." });
      if (error.isJoi && error.details.some(detail => detail.path.includes("password"))) {
        return res.status(400).json({ message: "Use a password with 12 to 128 characters." });
      }
      sendInventoryError(res, error);
    }
  }

  async deleteStore(req, res) {
    try {
      await this.prisma.store.delete({ where: { id: req.params.id } });
      res.status(204).end();
    } catch (error) {
      sendInventoryError(res, error);
    }
  }

  async setInventoryKey(req, res) {
    try {
      const key = req.raw.method === "DELETE" ? null : randomBytes(32).toString("hex");
      await this.prisma.store.update({
        where: { id: req.params.id },
        data: { inventory_key_hash: key ? hashInventoryKey(key) : null },
        select: { id: true },
      });
      res.set("Cache-Control", "no-store");
      res.status(200).json({ data: { key } });
    } catch (error) {
      sendInventoryError(res, error);
    }
  }

  async importFromStore(req, res) {
    try {
      const key = /^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization ?? "")?.[1];
      if (!key) return res.status(401).json({ message: "Valid store inventory key required." });
      const store = await this.prisma.store.findUnique({
        where: { id: req.params.id },
        select: { inventory_key_hash: true },
      });
      if (!store?.inventory_key_hash || !timingSafeEqual(
        Buffer.from(store.inventory_key_hash, "hex"),
        Buffer.from(hashInventoryKey(key), "hex"),
      )) {
        return res.status(401).json({ message: "Valid store inventory key required." });
      }
      await this.importInventory(req, res);
    } catch (error) {
      sendInventoryError(res, error);
    }
  }

  async importInventory(req, res, storeId = req.params.id) {
    try {
      const { categoryId, rows } = Joi.attempt(req.body, Joi.object({
        categoryId: Joi.string().trim().max(100),
        rows: Joi.array().items(importSchema).min(1).max(500).unique("sku").required(),
      }), { abortEarly: false });
      const [store, categories] = await Promise.all([
        this.prisma.store.findUnique({ where: { id: storeId }, select: { id: true } }),
        this.prisma.inventory_category.findMany({ select: { id: true, name: true } }),
      ]);
      if (!store) return res.status(404).json({ message: "Store not found." });

      const byId = new Map(categories.map(category => [category.id, category.id]));
      const byName = new Map();
      for (const category of categories) {
        const name = category.name.trim().toLowerCase();
        byName.set(name, byName.has(name) ? null : category.id);
      }

      const items = [];
      for (const [index, { sku, category, imageUrl, ...product }] of rows.entries()) {
        const id = category
          ? byId.get(category) ?? byName.get(category.toLowerCase())
          : byId.get(categoryId);
        if (!id) {
          const message = id === null
            ? `Product row ${index + 1}: category "${category}" is ambiguous. Use the category ID.`
            : `Product row ${index + 1}: enter an existing category name or ID.`;
          return res.status(400).json({ message });
        }
        items.push({ sku, imageUrl, data: { ...product, category_id: id } });
      }

      items.sort((left, right) => left.sku.localeCompare(right.sku));
      await this.prisma.$transaction(items.map(({ sku, imageUrl, data }) => {
        const image = imageUrl ? { id: uuidv4(), image_url: imageUrl } : undefined;
        return this.prisma.inventory_item.upsert({
          where: { store_id_sku: { store_id: storeId, sku } },
          create: {
            id: uuidv4(), store_id: storeId, sku, lens_id: "", ...data,
            imageUrls: image && { create: image },
          },
          update: { ...data, imageUrls: image && { deleteMany: {}, create: image } },
        });
      }));
      res.status(200).json({ data: { imported: items.length } });
    } catch (error) {
      sendInventoryError(res, error);
    }
  }

  async createProduct(req, res) {
    try {
      const { categoryId, name, brand, price, currency, description, lensId, colors, sizes, imageUrls, gender } = req.body;
      const data = await this.prisma.inventory_item.create({
        data: {
          id: uuidv4(),
          category_id: categoryId,
          name, brand, price, currency, description,
          lens_id: lensId ?? "",
          gender: gender || null,
          ...readStock(req.body),
          colors: colors && { create: colors.map(({ color, colorHex }) => ({ id: uuidv4(), color, color_hex: colorHex })) },
          sizes: sizes && { create: sizes.map(size => ({ id: uuidv4(), size })) },
          imageUrls: imageUrls && { create: imageUrls.map(image_url => ({ id: uuidv4(), image_url })) },
        },
        include: PRODUCT_INCLUDE,
      });
      res.status(201).json({ status: CommonConstants.SUCCESS_STATUS, data });
    } catch (error) {
      sendInventoryError(res, error);
    }
  }

  // Update product
  async updateProduct(req, res) {
    try {
      const { id } = req.params;
      const { categoryId, name, brand, price, currency, description, lensId, colors, sizes, imageUrls, gender } =
        req.body;

      const completeProduct = await this.prisma.inventory_item.update({
        where: { id },
        data: {
          category_id: categoryId,
          name, brand, price, currency, description,
          lens_id: lensId,
          gender: gender || null,
          ...readStock(req.body),
          colors: colors && { deleteMany: {}, create: colors.map(({ color, colorHex }) => ({ id: uuidv4(), color, color_hex: colorHex })) },
          sizes: sizes && { deleteMany: {}, create: sizes.map(size => ({ id: uuidv4(), size })) },
          imageUrls: imageUrls && { deleteMany: {}, create: imageUrls.map(image_url => ({ id: uuidv4(), image_url })) },
        },
        include: PRODUCT_INCLUDE,
      });

      res.status(200).json({
        status: CommonConstants.SUCCESS_STATUS,
        data: completeProduct,
        message: "Product updated successfully",
      });
    } catch (error) {
      sendInventoryError(res, error);
    }
  }

  // Delete product
  async deleteProduct(req, res) {
    try {
      const { id } = req.params;

      await this.prisma.$transaction([
        this.prisma.inventory_item_color.deleteMany({ where: { item_id: id } }),
        this.prisma.inventory_item_size.deleteMany({ where: { item_id: id } }),
        this.prisma.inventory_item_image_url.deleteMany({ where: { item_id: id } }),
        this.prisma.inventory_item_image.deleteMany({ where: { item_id: id } }),
        this.prisma.inventory_item.delete({ where: { id } }),
      ]);

      res.status(200).json({
        status: CommonConstants.SUCCESS_STATUS,
        message: "Product deleted successfully",
      });
    } catch (error) {
      sendInventoryError(res, error);
    }
  }

  // Upload product image — reads the raw multipart body itself (route is
  // registered with { skipBodyParse: true }) and stores the file in the R2
  // product-images bucket instead of the local `product_images/` disk directory.
  async uploadProductImage(req, res) {
    try {
      const { id } = req.params;

      const formData = await req.raw.formData();
      const file = formData.get("image");

      if (!file || typeof file === "string") {
        return res.status(400).json({
          status: CommonConstants.FAILURE_STATUS,
          message: "No image file provided",
        });
      }

      const extension = fileExtension(file.name || "");
      const extnameOk = ALLOWED_IMAGE_EXTENSIONS.test(extension);
      const mimetypeOk = ALLOWED_IMAGE_TYPES.test(file.type || "");

      if (!extnameOk || !mimetypeOk) {
        return res.status(400).json({
          status: CommonConstants.FAILURE_STATUS,
          message: "Only image files are allowed!",
        });
      }

      if (file.size > MAX_IMAGE_SIZE_BYTES) {
        return res.status(400).json({
          status: CommonConstants.FAILURE_STATUS,
          message: "Image exceeds the 5MB size limit",
        });
      }

      // Check if product exists
      const product = await this.prisma.inventory_item.findUnique({
        where: { id },
        select: { name: true, category: { select: { name: true } } },
      });

      if (!product) {
        return res.status(404).json({
          status: CommonConstants.FAILURE_STATUS,
          message: "Product not found",
        });
      }

      const image = await cleanProductImage(Buffer.from(await file.arrayBuffer()), this.openAIKey, req.raw.signal, false, product);
      if (req.raw.signal.aborted) return res.status(408).json({ message: "Image upload was cancelled." });
      const existingImage = await this.prisma.inventory_item_image_url.findFirst({ where: { item_id: id } });
      const objectKey = uuidv4() + ".webp";
      await this.productImagesBucket.put(objectKey, image, { httpMetadata: { contentType: "image/webp" } });

      let newImage;
      try {
        newImage = existingImage
          ? await this.prisma.inventory_item_image_url.update({
              where: { id: existingImage.id, image_url: existingImage.image_url },
              data: { image_url: objectKey },
            })
          : await this.prisma.inventory_item_image_url.create({ data: { id: uuidv4(), item_id: id, image_url: objectKey } });
      } catch (error) {
        await this.productImagesBucket.delete(objectKey).catch(() => {});
        throw error;
      }
      if (existingImage) await this.productImagesBucket.delete(existingImage.image_url).catch(() => {});

      res.status(200).json({
        status: CommonConstants.SUCCESS_STATUS,
        data: newImage,
        message: "Image uploaded successfully",
      });
    } catch (error) {
      if (error instanceof ProductImageCleanupError) {
        return res.status(error.status).json({ status: CommonConstants.FAILURE_STATUS, message: error.message });
      }
      console.error("Error uploading image:", error);
      res.status(500).json({
        status: CommonConstants.FAILURE_STATUS,
        message: "Internal server error",
      });
    }
  }

  // Delete product image
  async deleteProductImage(req, res) {
    try {
      const { id } = req.params;

      // Find the image record
      const imageRecord = await this.prisma.inventory_item_image_url.findFirst({
        where: { item_id: id },
      });

      if (!imageRecord) {
        return res.status(404).json({
          status: CommonConstants.FAILURE_STATUS,
          message: "Image not found",
        });
      }

      // Delete the object from R2
      await this.productImagesBucket.delete(imageRecord.image_url);

      // Delete the database record
      await this.prisma.inventory_item_image_url.delete({
        where: { id: imageRecord.id },
      });

      res.status(200).json({
        status: CommonConstants.SUCCESS_STATUS,
        message: "Image deleted successfully",
      });
    } catch (error) {
      console.error("Error deleting image:", error);
      res.status(500).json({
        status: CommonConstants.FAILURE_STATUS,
        message: "Internal server error",
      });
    }
  }

  // Serves a product image straight out of R2 by its object key. This replaces
  // the old `app.use('/product_images', express.static('product_images'))` line
  // in server.js (Workers has no local disk to serve from). Left unauthenticated
  // to match the old static-file route, which was also publicly reachable.
  async serveProductImage(req, res) {
    try {
      const { key } = req.params;
      const object = await this.productImagesBucket.get(key);

      if (!object) {
        return res.status(404).json({
          status: CommonConstants.FAILURE_STATUS,
          message: "Image not found",
        });
      }

      res.set("Content-Type", object.httpMetadata?.contentType || "application/octet-stream");
      res.status(200).end(object.body);
    } catch (error) {
      console.error("Error serving product image:", error);
      res.status(500).json({
        status: CommonConstants.FAILURE_STATUS,
        message: "Internal server error",
      });
    }
  }

  static registerRoutes(app, buildController) {
    const router = mountExpressController(app, buildController);

    const verifyAdmin = (c, req, res, next) => c.adminAuthMiddleware.verifyAdminToken(req, res, next);
    router.get("/admin/stores", verifyAdmin, (c, req, res) => c.listStores(req, res));
    router.post("/admin/stores", verifyAdmin, (c, req, res) => c.saveStore(req, res));
    router.put("/admin/stores/:id", verifyAdmin, (c, req, res) => c.saveStore(req, res));
    router.delete("/admin/stores/:id", verifyAdmin, (c, req, res) => c.deleteStore(req, res));
    router.post("/admin/stores/:id/inventory/import", verifyAdmin, (c, req, res) => c.importInventory(req, res));
    router.post("/admin/stores/:id/inventory-key", verifyAdmin, (c, req, res) => c.setInventoryKey(req, res));
    router.delete("/admin/stores/:id/inventory-key", verifyAdmin, (c, req, res) => c.setInventoryKey(req, res));
    router.post("/stores/:id/inventory/import", (c, req, res) => c.importFromStore(req, res));


    // NOTE: admin-token auth is intentionally disabled on this route in the
    // original Express code too (left commented out there) — preserved as-is.
    router.get(
      "/admin/products",
      verifyAdmin,
      (c, req, res) => c.getAllProducts(req, res)
    );

    router.get(
      "/admin/products/:id",
      (c, req, res, next) => c.adminAuthMiddleware.verifyAdminToken(req, res, next),
      (c, req, res) => c.getProductById(req, res)
    );

    router.post(
      "/admin/products",
      (c, req, res, next) => c.adminAuthMiddleware.verifyAdminToken(req, res, next),
      (c, req, res) => c.createProduct(req, res)
    );

    router.put(
      "/admin/products/:id",
      (c, req, res, next) => c.adminAuthMiddleware.verifyAdminToken(req, res, next),
      (c, req, res) => c.updateProduct(req, res)
    );

    router.delete(
      "/admin/products/:id",
      (c, req, res, next) => c.adminAuthMiddleware.verifyAdminToken(req, res, next),
      (c, req, res) => c.deleteProduct(req, res)
    );

    // Multipart body — parsed manually via req.raw.formData() in uploadProductImage.
    router.post(
      "/admin/products/:id/image",
      { skipBodyParse: true },
      (c, req, res, next) => c.adminAuthMiddleware.verifyAdminToken(req, res, next),
      (c, req, res) => c.uploadProductImage(req, res)
    );

    router.delete(
      "/admin/products/:id/image",
      (c, req, res, next) => c.adminAuthMiddleware.verifyAdminToken(req, res, next),
      (c, req, res) => c.deleteProductImage(req, res)
    );

    router.get("/product_images/:key", (c, req, res) => c.serveProductImage(req, res));
  }
}
