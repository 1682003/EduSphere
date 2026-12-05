import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";

const app = express();

app.use(helmet());
app.use(cors({
  origin: process.env.WEB_ORIGIN ?? "http://localhost:3000",
  credentials: true
}));
app.use(express.json({ limit: "2mb" }));

app.get("/health", (_req, res) => {
  res.status(200).json({
    status: "ok",
    service: "edusphere-api",
    timestamp: new Date().toISOString()
  });
});

app.get("/api/v1", (_req, res) => {
  res.json({
    name: "EduSphere API",
    version: "1.0.0",
    modules: [
      "authentication",
      "users",
      "courses",
      "enrollments",
      "lessons",
      "progress",
      "assessments",
      "attempts",
      "assignments",
      "grading",
      "certificates",
      "analytics",
      "notifications"
    ]
  });
});

const port = Number(process.env.PORT ?? 4000);

app.listen(port, () => {
  console.log(`EduSphere API listening on port ${port}`);
});
