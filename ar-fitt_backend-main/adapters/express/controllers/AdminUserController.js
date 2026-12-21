import Joi from "joi";
import { v4 as uuidv4 } from "uuid";
import { hashPassword } from "../../../middleware/crypto/passwordHashing.js";
import { mountExpressController } from "../../hono/expressCompat.js";
import { User } from "../../../entities/User.js";
import { CommonConstants } from "../../../infra/utils/common/Constants.js";

export class AdminUserController {
  constructor(prisma, adminAuthMiddleware) {
    this.prisma = prisma;
    this.adminAuthMiddleware = adminAuthMiddleware;
  }

  async createUser(req, res) {
    try {
      const { firstName, lastName, email, phone, gender, role, dob, password, tryOnLimit } = Joi.attempt(req.body, Joi.object({
        firstName: Joi.string().trim().max(100).required(),
        lastName: Joi.string().trim().max(100).required(),
        email: Joi.string().trim().lowercase().email({ tlds: false }).max(254).required(),
        phone: Joi.string().trim().max(40).allow("").default(""),
        gender: Joi.string().valid("male", "female", "other").required(),
        role: Joi.string().valid("user", "admin").default("user"),
        dob: Joi.date().iso().less("now").required(),
        password: Joi.string().min(8).max(128).required(),
        tryOnLimit: Joi.number().integer().min(0).max(2147483647).default(3),
      }));
      const now = new Date();
      const password_hash = await hashPassword(password);
      const user = await this.prisma.$transaction(async tx => {
        const created = await tx.user.create({
          data: {
            id: uuidv4(), email, first_name: firstName, last_name: lastName, phone, gender, role, dob,
            is_verified: true, is_subscribed: false, is_body_scanned: false, is_face_scanned: false,
            created_at: now, try_on_trial: { create: { limit: tryOnLimit } },
          },
        });
        await tx.user_credential.create({ data: { user_email: email, password_hash, created_at: now } });
        return created;
      });
      res.status(201).json({ data: { id: user.id } });
    } catch (error) {
      if (error.isJoi) return res.status(400).json({ message: error.message });
      if (error.code === "P2002") return res.status(409).json({ message: "An account with this email already exists." });
      console.error("Error creating user:", error);
      res.status(500).json({ message: "Could not create user." });
    }
  }

  // Get all users
  async getAllUsers(req, res) {
    try {
      const users = await this.prisma.user.findMany({
        include: {
          try_on_trial: { select: { uses: true, limit: true } },
        },
        orderBy: {
          created_at: "desc",
        },
      });

      const userEntities = users.map((user) => ({
        ...new User(
          user.id,
          user.email,
          user.first_name,
          user.last_name,
          user.phone,
          user.created_at,
          user.modified_at,
          user.gender,
          user.dob,
          user.is_verified,
          user.is_subscribed,
          user.is_body_scanned,
          user.is_face_scanned,
          user.role
        ),
        tryOnLimit: user.try_on_trial?.limit ?? 3,
        tryOnUses: user.try_on_trial?.uses ?? 0,
      }));

      res.status(200).json({
        status: CommonConstants.SUCCESS_STATUS,
        data: userEntities,
        message: "Users retrieved successfully",
      });
    } catch (error) {
      console.error("Error fetching users:", error);
      res.status(500).json({
        status: CommonConstants.FAILURE_STATUS,
        message: "Internal server error",
      });
    }
  }

  // Get user by ID
  async getUserById(req, res) {
    try {
      const { id } = req.params;
      const user = await this.prisma.user.findUnique({
        where: { id },
      });

      if (!user) {
        return res.status(404).json({
          status: CommonConstants.FAILURE_STATUS,
          message: "User not found",
        });
      }

      const userEntity = new User(
        user.id,
        user.email,
        user.first_name,
        user.last_name,
        user.phone,
        user.created_at,
        user.modified_at,
        user.gender,
        user.dob,
        user.is_verified,
        user.is_subscribed,
        user.is_body_scanned,
        user.is_face_scanned,
        user.role
      );

      res.status(200).json({
        status: CommonConstants.SUCCESS_STATUS,
        data: userEntity,
        message: "User retrieved successfully",
      });
    } catch (error) {
      console.error("Error fetching user:", error);
      res.status(500).json({
        status: CommonConstants.FAILURE_STATUS,
        message: "Internal server error",
      });
    }
  }

  // Update user
  async updateUser(req, res) {
    try {
      const { id } = req.params;
      const { firstName, lastName, email, phone, gender, role, tryOnLimit } = req.body;

      const parsedLimit = tryOnLimit === undefined || tryOnLimit === null || tryOnLimit === ""
        ? undefined
        : Joi.attempt(tryOnLimit, Joi.number().integer().min(0).max(2147483647));
      const normalizedEmail = email === undefined
        ? undefined
        : Joi.attempt(email, Joi.string().trim().lowercase().email({ tlds: false }).max(254).allow(""));
      if (role !== undefined) Joi.attempt(role, Joi.string().valid("user", "admin").allow(""));
      if (req.admin?.id === id && role && role !== "admin") {
        return res.status(409).json({ message: "You cannot remove your own admin role." });
      }

      const { updatedUser, trial } = await this.prisma.$transaction(async tx => {
        const currentUser = await tx.user.findUniqueOrThrow({ where: { id } });
        const updatedUser = await tx.user.update({
          where: { id },
          data: { first_name: firstName, last_name: lastName, email: normalizedEmail || undefined, phone, gender, role: role || undefined },
        });
        if (currentUser.email && updatedUser.email !== currentUser.email) {
          await tx.user_credential.updateMany({
            where: { user_email: currentUser.email },
            data: { user_email: updatedUser.email },
          });
          await tx.password_reset.deleteMany({ where: { user_email: currentUser.email } });
        }
        const trial = parsedLimit === undefined
          ? await tx.try_on_trial.findUnique({ where: { user_id: id } })
          : await tx.try_on_trial.upsert({
            where: { user_id: id },
            create: { user_id: id, limit: parsedLimit },
            update: { limit: parsedLimit },
          });
        return { updatedUser, trial };
      });

      const userEntity = {
        ...new User(
          updatedUser.id,
          updatedUser.email,
          updatedUser.first_name,
          updatedUser.last_name,
          updatedUser.phone,
          updatedUser.created_at,
          updatedUser.modified_at,
          updatedUser.gender,
          updatedUser.dob,
          updatedUser.is_verified,
          updatedUser.is_subscribed,
          updatedUser.is_body_scanned,
          updatedUser.is_face_scanned,
          updatedUser.role
        ),
        tryOnLimit: trial?.limit ?? 3,
        tryOnUses: trial?.uses ?? 0,
      };

      res.status(200).json({
        status: CommonConstants.SUCCESS_STATUS,
        data: userEntity,
        message: "User updated successfully",
      });
    } catch (error) {
      if (error.isJoi) return res.status(400).json({ message: error.message });
      if (error.code === "P2002") return res.status(409).json({ message: "An account with this email already exists." });
      if (error.code === "P2025") return res.status(404).json({ message: "User not found." });
      console.error("Error updating user:", error);
      res.status(500).json({
        status: CommonConstants.FAILURE_STATUS,
        message: "Internal server error",
      });
    }
  }

  // Delete user
  async deleteUser(req, res) {
    try {
      const { id } = req.params;

      if (req.admin?.id === id) return res.status(409).json({ message: "You cannot delete your own admin account." });
      await this.prisma.$transaction(async tx => {
        const user = await tx.user.delete({ where: { id } });
        if (user.email) {
          await tx.user_credential.deleteMany({ where: { user_email: user.email } });
          await tx.password_reset.deleteMany({ where: { user_email: user.email } });
        }
      });

      res.status(200).json({
        status: CommonConstants.SUCCESS_STATUS,
        message: "User deleted successfully",
      });
    } catch (error) {
      if (error.code === "P2025") return res.status(404).json({ message: "User not found." });
      console.error("Error deleting user:", error);
      res.status(500).json({
        status: CommonConstants.FAILURE_STATUS,
        message: "Internal server error",
      });
    }
  }

  static registerRoutes(app, buildController) {
    const router = mountExpressController(app, buildController);

    router.post(
      "/admin/users",
      (c, req, res, next) => c.adminAuthMiddleware.verifyAdminToken(req, res, next),
      (c, req, res) => c.createUser(req, res)
    );


    router.get(
      "/admin/users",
      (c, req, res, next) => c.adminAuthMiddleware.verifyAdminToken(req, res, next),
      (c, req, res) => c.getAllUsers(req, res)
    );

    router.get(
      "/admin/users/:id",
      (c, req, res, next) => c.adminAuthMiddleware.verifyAdminToken(req, res, next),
      (c, req, res) => c.getUserById(req, res)
    );

    router.put(
      "/admin/users/:id",
      (c, req, res, next) => c.adminAuthMiddleware.verifyAdminToken(req, res, next),
      (c, req, res) => c.updateUser(req, res)
    );

    router.delete(
      "/admin/users/:id",
      (c, req, res, next) => c.adminAuthMiddleware.verifyAdminToken(req, res, next),
      (c, req, res) => c.deleteUser(req, res)
    );
  }
}
