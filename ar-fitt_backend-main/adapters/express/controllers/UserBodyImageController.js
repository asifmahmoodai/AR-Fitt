import { mountExpressController } from "../../hono/expressCompat.js";
import util from "util";
import { fileTypeFromBuffer } from "file-type";
import { APIResponseMessage } from "../../../infra/utils/api_response/APIResponseMessage.js";
import { APIResponseConstants } from "../../../infra/utils/api_response/APIResponseConstants.js";
import { CommonConstants } from "../../../infra/utils/common/Constants.js";
import { curateApparel, normalizeSize } from "../../../usecases/inventory_item/CurateApparel.js";

import { User } from "../../../entities/User.js";

import { APIResponse } from "../../../infra/utils/api_response/APIResponse.js";

// For Node.js versions earlier than 18, run: npm install node-fetch to add the dependency

const defaultApiResponseMessage = new APIResponseMessage(
  APIResponseConstants.INTERNAL_SERVER_ERROR_MESSAGE,
  APIResponseConstants.INTERNAL_SERVER_ERROR_MESSAGE_CODE
);
const invalidTokenResponse = new APIResponseMessage(
  APIResponseConstants.INVALID_TOKEN_MESSAGE,
  APIResponseConstants.INVALID_TOKEN_CODE
);



export function parseBodyRecommendations(value) {
  if (typeof value !== "string") throw new Error("Missing recommendations");
  const fields = {};
  for (const line of value.split("\n")) {
    const match = line.replace(/\*\*/g, "").trim().match(/^(Size|Recommended shirt colors|Recommended shirts)\s*=\s*(.+)$/i);
    if (match) fields[match[1].toLowerCase()] = match[2].trim();
  }
  if (!fields.size || !fields['recommended shirt colors'] || !fields['recommended shirts']) throw new Error("Incomplete recommendations");
  return { size: fields.size, colors: fields['recommended shirt colors'], shirts: fields['recommended shirts'] };
}

export class UserBodyImageController {
  constructor(
    createUserBodyImageUseCase,
    fetchUserBodyImageUseCase,
    updateUserBodyImageUseCase,
    deleteUserBodyImageUseCase,
    fetchUserBodyImageURLUseCase,
    authServiceMiddleware,
    commonHeaders,
    createUserBodyImageValidation,
    fetchUserImageURLValidation,
    userRepository,
    prisma,
    config = {}
  ) {
    this.createUserBodyImageUseCase = createUserBodyImageUseCase;
    this.fetchUserBodyImageUseCase = fetchUserBodyImageUseCase;
    this.updateUserBodyImageUseCase = updateUserBodyImageUseCase;
    this.deleteUserBodyImageUseCase = deleteUserBodyImageUseCase;
    this.fetchUserBodyImageURLUseCase = fetchUserBodyImageURLUseCase;
    this.authServiceMiddleware = authServiceMiddleware;
    this.commonHeaders = commonHeaders;
    this.createUserBodyImageValidation = createUserBodyImageValidation;
    this.fetchUserImageURLValidation = fetchUserImageURLValidation;
    this.userRepository = userRepository;
    this.prisma = prisma;
    this.recommendationUrl = config.RECOMMENDATION_SERVICE_URL || "http://127.0.0.1:5000/recommend";
    this.fetch = fetch;
  }

  async createUserBodyImage(req, res) {
    const userType = req.userType;
    if (!req.userId) return res.status(401).json({ message: "Please sign in again before saving your scan." });
    const user = await this.prisma.user.findUnique({ where: { id: req.userId } });
    if (!user?.email) return res.status(404).json({ message: "Your account could not be found. Please sign in again." });
    const userIdentifier = user.email;
    const existingScan = user.is_body_scanned && await this.prisma.user_body_image.findUnique({
      where: { user_id: user.id }, select: { recommended_size: true },
    });
    if (existingScan && normalizeSize(existingScan.recommended_size)) {
      return res.status(409).json({ message: "You already have a saved body scan." });
    }

    let recommendations;
    let recommendedCategory;
    try {
      const gender = user.gender?.toLowerCase();
      const catalogue = await this.prisma.inventory_item.findMany({
        where: { category: { type: { equals: 'apparel', mode: 'insensitive' } },
          ...(['male', 'female'].includes(gender) ? { OR: [{ gender: null }, { gender: '' }, { gender: { in: [gender, 'unisex', 'any'], mode: 'insensitive' } }] } : {}) },
        select: { id: true, name: true, description: true, category: { select: { id: true, name: true } },
          colors: { select: { color: true } }, sizes: { select: { size: true } } },
        orderBy: { id: 'asc' }, take: 500,
      });
      const products = catalogue.map(p => ({
        id: p.id, name: p.name, category: p.category?.name, description: p.description?.slice(0, 240),
        colors: p.colors.map(c => c.color), sizes: p.sizes.map(s => s.size),
      }));
      const response = await this.fetch(this.recommendationUrl, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image: req.body.bodyImage, products }),
        signal: AbortSignal.timeout(55000),
      });
      const retakeMessage = "Use a clear, well-lit photo showing one person from head to feet.";
      if (response.status === 422) return res.status(422).json({ message: retakeMessage });
      if (response.status === 504) throw new DOMException("Recommendation service timed out", "TimeoutError");
      if (!response.ok) throw new Error(`Recommendation service HTTP ${response.status}`);
      const data = await response.json();
      recommendations = parseBodyRecommendations(data.recommendations);
      const size = normalizeSize(recommendations.size);
      if (!size || size === 'ONE') return res.status(422).json({ message: retakeMessage });
      recommendations.size = size;
      const availableIds = new Set(catalogue.filter(p => p.sizes.some(s => [size, 'ONE'].includes(normalizeSize(s.size)))).map(p => p.id));
      const recommendedIds = [...new Set(recommendations.shirts.split(',').map(id => id.trim()).filter(id => availableIds.has(id)))].slice(0, 4);
      recommendations.shirts = recommendedIds.join(', ') || 'None';
      const ranked = curateApparel(catalogue, {
        recommended_size: size,
        recommended_colors: recommendations.colors,
        recommended_shirts: recommendations.shirts,
      }).items;
      recommendedCategory = ranked[0]?.category;
    } catch (error) {
      const timedOut = error.name === "TimeoutError";
      console.error("Body scan analysis failed:", error.message, error.cause?.code ?? "");
      return res.status(timedOut ? 504 : 502).json({
        message: timedOut
          ? "Photo analysis timed out. Please try again or use Skip to continue."
          : "Photo analysis is temporarily unavailable. Please try again later or use Skip to continue.",
      });
    }
    let status = 201;
    if (existingScan) {
      // Replace legacy "Unknown" results only after a new photo succeeds.
      const updated = await this.prisma.user_body_image.updateMany({
        where: { user_id: user.id, recommended_size: existingScan.recommended_size },
        data: { body_image: req.body.bodyImage, recommended_size: recommendations.size,
          recommended_colors: recommendations.colors, recommended_shirts: recommendations.shirts },
      });
      if (!updated.count) return res.status(409).json({ message: "Your scan was already updated. Please refresh." });
      status = 200;
    } else {
      const result = await this.createUserBodyImageUseCase.execute(
        userIdentifier, req.body.bodyImage, userType,
        recommendations.size, recommendations.colors, recommendations.shirts
      );
      if (!result) return res.status(500).json({ message: "Unable to save your scan. Please try again." });
      status = result.getStatusCode();
      if (status >= 400) return res.status(status).json(result.getResponseMessage());
    }

    const saved = await this.prisma.user.findUnique({ where: { email: userIdentifier } });
    if (!saved) return res.status(404).json({ message: "Your account could not be found. Please sign in again." });
    const updatedUser = new User(
      saved.id, saved.email, saved.first_name, saved.last_name, saved.phone,
      saved.created_at, saved.modified_at, saved.gender, saved.dob,
      saved.is_verified, saved.is_subscribed, saved.is_body_scanned,
      saved.is_face_scanned, saved.role
    );
    updatedUser.recommendedSize = recommendations.size;
    updatedUser.recommendedCategory = recommendedCategory ?? null;
    return res.status(status).json(updatedUser);
  }

  async getUserByEmail(userEmail) {
      try {
        const result = await this.prisma.user.findUnique({
          where: {
            email: userEmail,
          },
        });

        console.log("Result");
        console.log(result);

        if (!result) {
          return [null, null];
        }

        const imageRecord = await this.prisma.user_body_image.findUnique({
          where: { user_id: result.id },
        });
        const recommendedSize = imageRecord ? imageRecord.recommended_size : null;
        return [
          new User(
            result.id,
            result.email,
            result.first_name,
            result.last_name,
            result.phone,
            result.created_at,
            result.modified_at,
            result.gender,
            result.dob,
            result.is_verified,
            result.is_subscribed,
            result.is_body_scanned,
            result.is_face_scanned,
            result.role
          ),
          null,
          recommendedSize
        ];
      } catch (error) {
        console.log("failed to read user from db, error: ", error);
        return [null, error];
      }
    }

  async fetchUserBodyImage(req, res) {
    const userID = req.params.userID;
    const useCaseResponse = await this.fetchUserBodyImageUseCase.execute(
      userID
    );
    if (useCaseResponse == null) {
      res
        .status(APIResponseConstants.INTERNAL_SERVER_ERROR_STATUS_CODE)
        .send(JSON.stringify(defaultApiResponseMessage));
    } else {
      if (
        typeof useCaseResponse.getResponseMessage().getMessage() == "string"
      ) {
        res
          .status(useCaseResponse.getStatusCode())
          .send(JSON.stringify(useCaseResponse.getResponseMessage()));
        return;
      }

      var imageType, imageName;
      try {
        const imageFileType = await fileTypeFromBuffer(
          useCaseResponse.getResponseMessage().getMessage().getBodyImage()
        );
        imageType = imageFileType.mime;
        imageName = util.format("image.%s", imageFileType.ext);
      } catch (error) {
        console.log("failed to detect image type, error: ", error);
        // fallback if image type is not detected
        imageType = "image/png";
        imageName = "image.png";
      }

      res.writeHead(useCaseResponse.getStatusCode(), {
        "Content-Disposition": util.format(
          'attachment; filename="%s"',
          imageName
        ),
        "Content-Type": imageType,
      });
      res.end(useCaseResponse.getResponseMessage().getMessage().getBodyImage());
    }
  }

  async updateUserBodyImage(req, res) {
    const userType = req.userType;
    const bodyImage = req.body.bodyImage;
    var userIdentifier;

    switch (userType) {
      case CommonConstants.REGISTERED_USER_TYPE:
        userIdentifier = req.body.email;
        break;
      case CommonConstants.GUEST_USER_TYPE:
        userIdentifier = req.body.userID;
        break;
      default:
        res
          .status(APIResponseConstants.INVALID_TOKEN_STATUS_CODE)
          .send(JSON.stringify(invalidTokenResponse));
        return;
    }

    if (userIdentifier == null) {
      res
        .status(APIResponseConstants.INTERNAL_SERVER_ERROR_STATUS_CODE)
        .send(JSON.stringify(defaultApiResponseMessage));
      return;
    }

    const useCaseResponse = await this.updateUserBodyImageUseCase.execute(
      userIdentifier,
      bodyImage,
      userType
    );

    if (useCaseResponse == null) {
      res
        .status(APIResponseConstants.INTERNAL_SERVER_ERROR_STATUS_CODE)
        .send(JSON.stringify(defaultApiResponseMessage));
    } else {
      res
        .status(useCaseResponse.getStatusCode())
        .send(JSON.stringify(useCaseResponse.getResponseMessage()));
    }
  }

  async deleteUserBodyImage(req, res) {
    const userType = req.userType;
    var userIdentifier;

    switch (userType) {
      case CommonConstants.REGISTERED_USER_TYPE:
        userIdentifier = req.query.email;
        break;
      case CommonConstants.GUEST_USER_TYPE:
        userIdentifier = req.query.userID;
        break;
      default:
        res
          .status(APIResponseConstants.INVALID_TOKEN_STATUS_CODE)
          .send(JSON.stringify(invalidTokenResponse));
        return;
    }

    if (userIdentifier == null) {
      res
        .status(APIResponseConstants.INTERNAL_SERVER_ERROR_STATUS_CODE)
        .send(JSON.stringify(defaultApiResponseMessage));
      return;
    }

    const useCaseResponse = await this.deleteUserBodyImageUseCase.execute(
      userIdentifier,
      userType
    );
    if (useCaseResponse == null) {
      res
        .status(APIResponseConstants.INTERNAL_SERVER_ERROR_STATUS_CODE)
        .send(JSON.stringify(defaultApiResponseMessage));
    } else {
      res
        .status(useCaseResponse.getStatusCode())
        .send(JSON.stringify(useCaseResponse.getResponseMessage()));
    }
  }

  async fetchUserBodyImageURL(req, res) {
    const userType = req.userType;
    var userIdentifier;

    switch (userType) {
      case CommonConstants.REGISTERED_USER_TYPE:
        userIdentifier = req.query.email;
        break;
      case CommonConstants.GUEST_USER_TYPE:
        userIdentifier = req.query.userID;
        break;
      default:
        res
          .status(APIResponseConstants.INVALID_TOKEN_STATUS_CODE)
          .send(JSON.stringify(invalidTokenResponse));
        return;
    }

    if (userIdentifier == null) {
      res
        .status(APIResponseConstants.INTERNAL_SERVER_ERROR_STATUS_CODE)
        .send(JSON.stringify(defaultApiResponseMessage));
      return;
    }

    const useCaseResponse = await this.fetchUserBodyImageURLUseCase.execute(
      userIdentifier,
      userType
    );
    if (useCaseResponse == null) {
      res
        .status(APIResponseConstants.INTERNAL_SERVER_ERROR_STATUS_CODE)
        .send(JSON.stringify(defaultApiResponseMessage));
    } else {
      res
        .status(useCaseResponse.getStatusCode())
        .send(JSON.stringify(useCaseResponse.getResponseMessage()));
    }
  }

  static registerRoutes(app, buildController) {
    const router = mountExpressController(app, buildController);
    router.post(
      "/bodyImage",
      (c, req, res, next) => c.commonHeaders.addCommonHeaders(req, res, next),
      (c, req, res, next) => c.authServiceMiddleware.verifyToken(CommonConstants.ALL_USERS_ACCESS, req, res, next),
      (c, req, res, next) => c.createUserBodyImageValidation.validate(req, res, next),
      (c, req, res) => c.createUserBodyImage(req, res)
    );
    router.get(
      "/bodyImage/:userID",
      (c, req, res, next) => c.commonHeaders.addCommonHeaders(req, res, next),
      (c, req, res) => c.fetchUserBodyImage(req, res)
    );
    router.put(
      "/bodyImage",
      (c, req, res, next) => c.commonHeaders.addCommonHeaders(req, res, next),
      (c, req, res, next) => c.authServiceMiddleware.verifyToken(CommonConstants.ALL_USERS_ACCESS, req, res, next),
      (c, req, res, next) => c.createUserBodyImageValidation.validate(req, res, next),
      (c, req, res) => c.updateUserBodyImage(req, res)
    );
    router.delete(
      "/bodyImage",
      (c, req, res, next) => c.commonHeaders.addCommonHeaders(req, res, next),
      (c, req, res, next) => c.authServiceMiddleware.verifyToken(CommonConstants.ALL_USERS_ACCESS, req, res, next),
      (c, req, res, next) => c.fetchUserImageURLValidation.validate(req, res, next),
      (c, req, res) => c.deleteUserBodyImage(req, res)
    );
    router.get(
      "/bodyImage",
      (c, req, res, next) => c.commonHeaders.addCommonHeaders(req, res, next),
      (c, req, res, next) => c.authServiceMiddleware.verifyToken(CommonConstants.ALL_USERS_ACCESS, req, res, next),
      (c, req, res, next) => c.fetchUserImageURLValidation.validate(req, res, next),
      (c, req, res) => c.fetchUserBodyImageURL(req, res)
    );
  }
}
