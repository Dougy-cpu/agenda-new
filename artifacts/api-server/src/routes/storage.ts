import express, { Router, type IRouter, type Request, type Response } from "express";
import { promises as fs } from "fs";
import path from "path";
import { randomUUID } from "crypto";
import {
  RequestUploadUrlBody,
  RequestUploadUrlResponse,
} from "@workspace/api-zod";

const router: IRouter = Router();

const UPLOADS_DIR = path.join(process.cwd(), "data", "uploads");

async function ensureUploadsDir() {
  await fs.mkdir(UPLOADS_DIR, { recursive: true });
}

/**
 * POST /storage/uploads/request-url
 *
 * Returns a server-side upload URL. The client PUTs the raw file body to
 * the returned uploadURL, then references objectPath to serve the file.
 */
router.post("/storage/uploads/request-url", async (req: Request, res: Response) => {
  const parsed = RequestUploadUrlBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Missing or invalid required fields" });
    return;
  }

  try {
    const { name, size, contentType } = parsed.data;
    const objectId = randomUUID();
    const objectPath = `/objects/uploads/${objectId}`;
    const uploadURL = `/api/storage/uploads/direct/${objectId}`;

    res.json(
      RequestUploadUrlResponse.parse({
        uploadURL,
        objectPath,
        metadata: { name, size, contentType },
      }),
    );
  } catch (error) {
    req.log.error({ err: error }, "Error generating upload URL");
    res.status(500).json({ error: "Failed to generate upload URL" });
  }
});

/**
 * PUT /storage/uploads/direct/:objectId
 *
 * Receive a raw file body and save it to the local uploads directory.
 */
router.put(
  "/storage/uploads/direct/:objectId",
  express.raw({ type: "*/*", limit: "50mb" }),
  async (req: Request, res: Response) => {
    const { objectId } = req.params;
    const contentType = (req.headers["content-type"] as string) || "application/octet-stream";

    try {
      await ensureUploadsDir();
      const buffer = req.body as Buffer;
      await fs.writeFile(path.join(UPLOADS_DIR, objectId), buffer);
      await fs.writeFile(
        path.join(UPLOADS_DIR, `${objectId}.meta`),
        JSON.stringify({ contentType })
      );
      res.status(200).json({ ok: true });
    } catch (error) {
      req.log.error({ err: error }, "Error saving uploaded file");
      res.status(500).json({ error: "Failed to save uploaded file" });
    }
  }
);

/**
 * GET /storage/objects/uploads/:objectId
 *
 * Serve an uploaded file from the local uploads directory.
 */
router.get("/storage/objects/uploads/:objectId", async (req: Request, res: Response) => {
  const { objectId } = req.params;

  try {
    const filePath = path.join(UPLOADS_DIR, objectId);
    const metaPath = path.join(UPLOADS_DIR, `${objectId}.meta`);

    let contentType = "application/octet-stream";
    try {
      const meta = JSON.parse(await fs.readFile(metaPath, "utf-8"));
      contentType = meta.contentType || contentType;
    } catch {
      // No meta file — use default
    }

    const buffer = await fs.readFile(filePath);
    res.setHeader("Content-Type", contentType);
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    res.send(buffer);
  } catch (error: any) {
    if (error.code === "ENOENT") {
      res.status(404).json({ error: "File not found" });
      return;
    }
    req.log.error({ err: error }, "Error serving uploaded file");
    res.status(500).json({ error: "Failed to serve file" });
  }
});

export default router;
