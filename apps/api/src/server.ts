import "dotenv/config";
import "express-async-errors";
import express, { Request, Response, NextFunction } from "express";
import cors from "cors";
import helmet from "helmet";
import crypto from "crypto";
import authRoutes from "./routes/auth";
import courseRoutes from "./routes/courses";
import learningRoutes from "./routes/learning";
import assessmentsRoutes from "./routes/assessments";
import assignmentsRoutes from "./routes/assignments";
import certificatesRoutes from "./routes/certificates";
import { prisma } from "./services/prisma";

import adminRoutes from "./routes/admin";

const app = express();

app.disable("x-powered-by");
app.use(helmet());

const allowedOrigins = new Set([
  "http://localhost:3000",
  "http://127.0.0.1:3000",
  "http://localhost:3100",
  "http://127.0.0.1:3100",
  "http://localhost:3101",
  "http://127.0.0.1:3101",
  ...(process.env.WEB_ORIGIN ? [process.env.WEB_ORIGIN] : [])
]);

app.use(cors({
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.has(origin)) {
      return callback(null, true);
    }
    return callback(new Error("Origin not allowed by CORS"));
  },
  credentials: true
}));

app.use(express.json({ limit: "2mb" }));

app.use((req, res, next) => {
  const requestId = crypto.randomUUID();
  res.setHeader("X-Request-ID", requestId);
  next();
});

app.get("/health", async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;

    res.status(200).json({
      status: "ok",
      service: "edusphere-api",
      database: "connected",
      timestamp: new Date().toISOString()
    });
  } catch {
    res.status(503).json({
      status: "error",
      service: "edusphere-api",
      database: "unavailable"
    });
  }
});

app.get("/api/v1", (_req, res) => {
  res.json({
    name: "EduSphere API",
    version: "1.0.0",
    modules: [
      "authentication",
      "courses",
      "enrollments",
      "learning",
      "assessments",
      "assignments",
      "certificates"
    ]
  });
});

app.use("/api/v1/auth", authRoutes);
app.use("/api/v1/courses", courseRoutes);
app.use("/api/v1/learning", learningRoutes);
app.use("/api/v1/assessments", assessmentsRoutes);
app.use("/api/v1/assignments", assignmentsRoutes);
app.use("/api/v1/certificates", certificatesRoutes);
app.use("/api/v1/admin", adminRoutes);

app.use((_req, res) => {
  res.status(404).json({
    error: "Route not found"
  });
});

app.use((
  error: Error,
  _req: Request,
  res: Response,
  _next: NextFunction
) => {
  console.error("API error:", error.message);

  res.status(500).json({
    error: "Internal server error"
  });
});

const port = Number(process.env.PORT ?? 4000);

if (require.main === module) {
  app.listen(port, () => {
    console.log(`EduSphere API listening on port ${port}`);
  });
}

export default app;
