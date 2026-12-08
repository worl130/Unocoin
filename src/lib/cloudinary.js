const cloudName = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME;
const uploadPreset = import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET;

export const isCloudinaryConfigured = Boolean(cloudName && uploadPreset);

/**
 * Uploads an image using a Cloudinary unsigned preset.
 * Restrict the preset in Cloudinary (image-only, size limits, allowed formats,
 * and a dedicated folder). Never place the Cloudinary API secret in the browser.
 */
export async function uploadImage(file) {
  if (!isCloudinaryConfigured) throw new Error("Cloudinary is not configured yet.");
  if (!file || !file.type.startsWith("image/")) throw new Error("Choose an image file.");
  const body = new FormData();
  body.append("file", file);
  body.append("upload_preset", uploadPreset);
  const response = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
    method: "POST",
    body
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result?.error?.message || "Image upload failed.");
  return { url: result.secure_url, publicId: result.public_id, width: result.width, height: result.height };
}