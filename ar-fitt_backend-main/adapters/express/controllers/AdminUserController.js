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
      const { firstName, lastName, email, phone, gender, role, dob, password } = Joi.attempt(req.body, Joi.object({
        firstName: Joi.string().trim().max(100).required(),
        lastName: Joi.string().trim().max(100).required(),
        email: Joi.string().trim().lowercase().email({ tlds: false }).max(254).required(),
        phone: Joi.string().trim().max(40).allow("").default(""),
        gender: Joi.string().valid("male", "female", "other").required(),
        role: Joi.string().valid("user", "admin").default("user"),
        dob: Joi.date().iso().less("now").required(),
        password: Joi.string().min(8).max(128).required(),
        tryOnLimit: Joi.any().strip(),
      }));
      const now = new Date();
      const password_hash = await hashPassword(password);
      const user = await this.prisma.$transaction(async tx => {
        const created = await tx.user.create({
          data: {
            id: uuidv4(), email, first_name: firstName, last_name: lastName, phone, gender, role, dob,
            is_verified: true, is_subscribed: false, is_body_scanned: false, is_face_scanned: false,
            created_at: now,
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

  async userViews(users) {
    const candidates = users.filter(user => user.is_subscribed && user.email !== user.id + "@example.com");
    const subscriptions = candidates.length ? await this.prisma.user_subscription.findMany({
      where: {
        user_id: { in: candidates.map(user => user.id) },
        subscription_id: { startsWith: "sub_" },
      },
      select: { user_id: true, subscription_id: true },
    }) : [];
    const paidUsers = new Set(subscriptions
      .filter(subscription => /^sub_[a-z0-9]+$/i.test(subscription.subscription_id))
      .map(subscription => subscription.user_id));

    return users.map(user => ({
      ...new User(
        user.id, user.email, user.first_name, user.last_name, user.phone,
        user.created_at, user.modified_at, user.gender, user.dob,
        user.is_verified, paidUsers.has(user.id), user.is_body_scanned, user.is_face_scanned, user.role
      ),
      isGuest: user.email === user.id + "@example.com",
    }));
  }

  // Get all users
  async getAllUsers(req, res) {
    try {
      const users = await this.prisma.user.findMany({ orderBy: { created_at: "desc" } });
      const userEntities = await this.userViews(users);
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

      const [userEntity] = await this.userViews([user]);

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
      const { firstName, lastName, email, phone, gender, role } = req.body;

      const normalizedEmail = email === undefined
        ? undefined
        : Joi.attempt(email, Joi.string().trim().lowercase().email({ tlds: false }).max(254).allow(""));
      if (role !== undefined) Joi.attempt(role, Joi.string().valid("user", "admin").allow(""));
      if (req.admin?.id === id && role && role !== "admin") {
        return res.status(409).json({ message: "You cannot remove your own admin role." });
      }

      const updatedUser = await this.prisma.$transaction(async tx => {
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
        return updatedUser;
      });

      const [userEntity] = await this.userViews([updatedUser]);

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
