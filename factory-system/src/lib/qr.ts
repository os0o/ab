import "server-only";
import QRCode from "qrcode";
import { headers } from "next/headers";

/** رابط كامل للصفحة حسب عنوان الخادم الذي فُتحت منه (حتى يعمل المسح من الجوال على نفس الشبكة) */
export async function absoluteUrl(path: string) {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? "http";
  return `${proto}://${host}${path}`;
}

export async function qrSvg(text: string, size = 120) {
  return QRCode.toString(text, { type: "svg", margin: 0, width: size, errorCorrectionLevel: "M" });
}
