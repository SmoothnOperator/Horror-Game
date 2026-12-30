import type { FastifyReply, FastifyRequest } from "fastify";
import type { EnvConfig } from "../config/env.js";
import { safeEqualString, verifyJwt } from "../utils/crypto.js";

declare module "fastify" {
  interface FastifyRequest {
    playerId?: string;
  }
}

export function extractBearerToken(headerValue?: string): string | null {
  if (!headerValue) return null;
  const parts = headerValue.trim().split(/\s+/);
  if (parts.length !== 2 || parts[0].toLowerCase() !== "bearer") return null;
  return parts[1] || null;
}

export function createAuthGuard(env: EnvConfig) {
  return async function requireAuth(
    request: FastifyRequest,
    reply: FastifyReply
  ): Promise<void> {
    const token = extractBearerToken(request.headers.authorization);
    if (!token) {
      await reply.code(401).send({ error: "UNAUTHORIZED", message: "Missing bearer token." });
      return;
    }
    const payload = verifyJwt(token, env.JWT_ACCESS_SECRET, "access");
    if (!payload) {
      await reply.code(401).send({ error: "UNAUTHORIZED", message: "Invalid or expired token." });
      return;
    }
    request.playerId = payload.sub;
  };
}

export function createOptionalAuth(env: EnvConfig) {
  return async function optionalAuth(request: FastifyRequest): Promise<void> {
    const token = extractBearerToken(request.headers.authorization);
    if (!token) return;
    const payload = verifyJwt(token, env.JWT_ACCESS_SECRET, "access");
    if (payload) {
      request.playerId = payload.sub;
    }
  };
}

export function createAdminGuard(env: EnvConfig) {
  return async function requireAdmin(
    request: FastifyRequest,
    reply: FastifyReply
  ): Promise<void> {
    const key = request.headers["x-admin-api-key"];
    if (typeof key !== "string" || !safeEqualString(key, env.ADMIN_API_KEY)) {
      await reply.code(403).send({ error: "FORBIDDEN", message: "Invalid admin API key." });
    }
  };
}
