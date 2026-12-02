import "server-only";
import { getSetting } from "@/lib/settings";
import { getSessionUser } from "@/lib/auth/session";

/** يعيد المحتوى المنشور، أو المسودة لمعاينة موظف مخوّل (?preview=draft). */
export async function getPublicContent(preview?: string | string[]) {
  if (preview === "draft") {
    const u = await getSessionUser();
    if (u && u.permissions.has("content.edit")) return { content: await getSetting("content_draft"), isPreview: true };
  }
  return { content: await getSetting("content"), isPreview: false };
}
