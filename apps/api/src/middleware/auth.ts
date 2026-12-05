import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { UserRole } from "@prisma/client";

export interface AuthRequest extends Request {
  user?: {
    id: string;
    email: string;
    role: UserRole;
  };
}

interface AccessPayload {
  sub: string;
  email: string;
  role: UserRole;
}

export function authenticate(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  const header = req.headers.authorization;

  if (!header?.startsWith("Bearer ")) {
    return res.status(401).json({
      error: "Authentication required"
    });
  }

  const token = header.slice(7);
  const secret = process.env.JWT_ACCESS_SECRET;

  if (!secret) {
    return res.status(500).json({
      error: "Authentication configuration unavailable"
    });
  }

  try {
    const payload = jwt.verify(token, secret) as AccessPayload;

    if (!payload.sub || !payload.email || !payload.role) {
      return res.status(401).json({
        error: "Invalid access token"
      });
    }

    req.user = {
      id: payload.sub,
      email: payload.email,
      role: payload.role
    };

    next();
  } catch {
    return res.status(401).json({
      error: "Invalid or expired access token"
    });
  }
}

export function authorize(...roles: UserRole[]) {
  return (
    req: AuthRequest,
    res: Response,
    next: NextFunction
  ) => {
    if (!req.user) {
      return res.status(401).json({
        error: "Authentication required"
      });
    }

    if (!roles.includes(req.user.role)) {
      return res.status(403).json({
        error: "Insufficient permissions"
      });
    }

    next();
  };
}