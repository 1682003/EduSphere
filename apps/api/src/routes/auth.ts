import { Router, Request, Response } from "express";
import { z } from "zod";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import crypto from "crypto";
import { prisma } from "../services/prisma";
import { authenticate, AuthRequest } from "../middleware/auth";

const router = Router();

const registerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(255),
  password: z.string().min(8).max(128)
});

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1)
});

function accessSecret() {
  const value = process.env.JWT_ACCESS_SECRET;
  if (!value) throw new Error("JWT_ACCESS_SECRET is not configured");
  return value;
}

function refreshSecret() {
  const value = process.env.JWT_REFRESH_SECRET;
  if (!value) throw new Error("JWT_REFRESH_SECRET is not configured");
  return value;
}

function createAccessToken(user: {
  id: string;
  email: string;
  role: string;
}) {
  return jwt.sign(
    {
      email: user.email,
      role: user.role
    },
    accessSecret(),
    {
      subject: user.id,
      expiresIn: "15m"
    }
  );
}

function hashToken(token: string) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

async function createRefreshToken(userId: string) {
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

  const token = jwt.sign(
    { jti: crypto.randomUUID() },
    refreshSecret(),
    {
      subject: userId,
      expiresIn: "7d"
    }
  );

  await prisma.refreshToken.create({
    data: {
      tokenHash: hashToken(token),
      userId,
      expiresAt
    }
  });

  return token;
}

function authResponse(user: {
  id: string;
  name: string;
  email: string;
  role: string;
}) {
  return {
    user,
    accessToken: createAccessToken(user)
  };
}

router.post("/register", async (req: Request, res: Response) => {
  const parsed = registerSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      error: "Invalid registration data",
      details: parsed.error.flatten()
    });
  }

  const email = parsed.data.email.toLowerCase();

  const existing = await prisma.user.findUnique({
    where: { email }
  });

  if (existing) {
    return res.status(409).json({
      error: "An account with this email already exists"
    });
  }

  const passwordHash = await bcrypt.hash(parsed.data.password, 12);

  const user = await prisma.user.create({
    data: {
      name: parsed.data.name,
      email,
      passwordHash,
      role: "LEARNER"
    },
    select: {
      id: true,
      name: true,
      email: true,
      role: true
    }
  });

  const refreshToken = await createRefreshToken(user.id);

  return res.status(201).json({
    ...authResponse(user),
    refreshToken
  });
});

router.post("/login", async (req: Request, res: Response) => {
  const parsed = loginSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      error: "Invalid login data"
    });
  }

  const user = await prisma.user.findUnique({
    where: {
      email: parsed.data.email.toLowerCase()
    }
  });

  if (!user || !(await bcrypt.compare(
    parsed.data.password,
    user.passwordHash
  ))) {
    return res.status(401).json({
      error: "Invalid email or password"
    });
  }

  const refreshToken = await createRefreshToken(user.id);

  return res.json({
    ...authResponse(user),
    refreshToken
  });
});

router.post("/refresh", async (req: Request, res: Response) => {
  const token = req.body?.refreshToken;

  if (typeof token !== "string" || token.length < 32) {
    return res.status(400).json({
      error: "Valid refresh token required"
    });
  }

  let payload: { sub?: string };

  try {
    payload = jwt.verify(token, refreshSecret()) as { sub?: string };
  } catch {
    return res.status(401).json({
      error: "Invalid or expired refresh token"
    });
  }

  if (!payload.sub) {
    return res.status(401).json({
      error: "Invalid refresh token"
    });
  }

  const tokenHash = hashToken(token);

  const stored = await prisma.refreshToken.findUnique({
    where: { tokenHash },
    include: { user: true }
  });

  if (
    !stored ||
    stored.userId !== payload.sub ||
    stored.revokedAt ||
    stored.expiresAt <= new Date()
  ) {
    return res.status(401).json({
      error: "Refresh token expired or revoked"
    });
  }

  const newExpiry = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

  const newToken = jwt.sign(
    { jti: crypto.randomUUID() },
    refreshSecret(),
    {
      subject: stored.userId,
      expiresIn: "7d"
    }
  );

  const result = await prisma.$transaction(async (tx) => {
    const revoked = await tx.refreshToken.updateMany({
      where: {
        id: stored.id,
        revokedAt: null
      },
      data: {
        revokedAt: new Date()
      }
    });

    if (revoked.count !== 1) {
      throw new Error("REFRESH_TOKEN_ALREADY_USED");
    }

    await tx.refreshToken.create({
      data: {
        tokenHash: hashToken(newToken),
        userId: stored.userId,
        expiresAt: newExpiry
      }
    });

    return stored.user;
  });

  return res.json({
    ...authResponse(result),
    refreshToken: newToken
  });
});

router.post("/logout", async (req: Request, res: Response) => {
  const token = req.body?.refreshToken;

  if (typeof token === "string") {
    await prisma.refreshToken.updateMany({
      where: {
        tokenHash: hashToken(token),
        revokedAt: null
      },
      data: {
        revokedAt: new Date()
      }
    });
  }

  return res.json({
    message: "Logged out successfully"
  });
});

router.get("/me", authenticate, async (req: AuthRequest, res: Response) => {
  const user = await prisma.user.findUnique({
    where: { id: req.user!.id },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      createdAt: true
    }
  });

  if (!user) {
    return res.status(404).json({
      error: "User not found"
    });
  }

  return res.json({ user });
});

export default router;