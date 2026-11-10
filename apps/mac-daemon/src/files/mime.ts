/**
 * Extension to MIME type mapping.
 *
 * Provides a lightweight, dependency-free MIME type lookup based on file
 * extensions. Covers common text, code, image, audio, video, and document
 * types. Falls back to `application/octet-stream` for unknown extensions.
 */

const EXTENSION_TO_MIME: Record<string, string> = {
  // Text
  txt: "text/plain",
  md: "text/markdown",
  markdown: "text/markdown",
  rtf: "text/rtf",
  csv: "text/csv",
  tsv: "text/tab-separated-values",
  log: "text/plain",

  // Code
  js: "text/javascript",
  mjs: "text/javascript",
  cjs: "text/javascript",
  ts: "text/typescript",
  mts: "text/typescript",
  cts: "text/typescript",
  jsx: "text/javascript",
  tsx: "text/typescript",
  json: "application/json",
  jsonc: "application/json",
  html: "text/html",
  htm: "text/html",
  css: "text/css",
  scss: "text/scss",
  sass: "text/sass",
  less: "text/less",
  xml: "application/xml",
  svg: "image/svg+xml",
  yaml: "application/yaml",
  yml: "application/yaml",
  toml: "application/toml",
  ini: "text/plain",
  cfg: "text/plain",
  conf: "text/plain",
  py: "text/x-python",
  rb: "text/x-ruby",
  php: "text/x-php",
  go: "text/x-go",
  rs: "text/x-rust",
  java: "text/x-java",
  kt: "text/x-kotlin",
  swift: "text/x-swift",
  c: "text/x-c",
  h: "text/x-c",
  cpp: "text/x-c++",
  cc: "text/x-c++",
  cxx: "text/x-c++",
  hpp: "text/x-c++",
  hh: "text/x-c++",
  cs: "text/x-csharp",
  sh: "application/x-sh",
  bash: "application/x-sh",
  zsh: "application/x-sh",
  fish: "application/x-sh",
  ps1: "application/x-powershell",
  sql: "application/sql",
  dockerfile: "text/plain",
  makefile: "text/plain",
  cmake: "text/plain",
  gradle: "text/plain",
  ktm: "text/plain",

  // Images
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
  bmp: "image/bmp",
  ico: "image/vnd.microsoft.icon",
  tiff: "image/tiff",
  tif: "image/tiff",
  heic: "image/heic",
  heif: "image/heif",
  raw: "image/x-raw",
  dng: "image/x-adobe-dng",

  // Audio
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg",
  flac: "audio/flac",
  aac: "audio/aac",
  m4a: "audio/mp4",
  opus: "audio/opus",
  // webm can be audio or video, default to video
  // webm: "audio/webm",

  // Video
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
  avi: "video/x-msvideo",
  mkv: "video/x-matroska",
  flv: "video/x-flv",
  mpg: "video/mpeg",
  mpeg: "video/mpeg",
  "3gp": "video/3gpp",
  "3g2": "video/3gpp2",

  // Documents
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  odt: "application/vnd.oasis.opendocument.text",
  ods: "application/vnd.oasis.opendocument.spreadsheet",
  odp: "application/vnd.oasis.opendocument.presentation",
  epub: "application/epub+zip",

  // Archives
  zip: "application/zip",
  tar: "application/x-tar",
  gz: "application/gzip",
  tgz: "application/gzip",
  bz2: "application/x-bzip2",
  xz: "application/x-xz",
  "7z": "application/x-7z-compressed",
  rar: "application/vnd.rar",

  // Fonts
  woff: "font/woff",
  woff2: "font/woff2",
  ttf: "font/ttf",
  otf: "font/otf",
  eot: "application/vnd.ms-fontobject",

  // Other
  wasm: "application/wasm",
  map: "application/json",
  lock: "text/plain",
  gitignore: "text/plain",
  gitattributes: "text/plain",
  editorconfig: "text/plain",
  eslintignore: "text/plain",
  prettierignore: "text/plain",
  dockerignore: "text/plain",
};

/**
 * Get MIME type from a file path or extension.
 * Returns `application/octet-stream` if unknown.
 */
export function getMimeType(pathOrExtension: string): string {
  // Extract filename from path
  const filename = pathOrExtension.split("/").pop() ?? "";

  // Handle dotfiles with no extension (e.g., .env, .gitignore)
  if (filename.startsWith(".") && !filename.slice(1).includes(".")) {
    const dotfileMime: Record<string, string> = {
      ".env": "text/plain",
      ".env.local": "text/plain",
      ".env.production": "text/plain",
      ".gitignore": "text/plain",
      ".gitattributes": "text/plain",
      ".editorconfig": "text/plain",
      ".eslintignore": "text/plain",
      ".prettierignore": "text/plain",
      ".dockerignore": "text/plain",
      ".npmignore": "text/plain",
    };
    return dotfileMime[filename.toLowerCase()] ?? "text/plain";
  }

  // Extract extension from path
  const ext = filename.split(".").pop()?.toLowerCase();

  if (!ext) {
    return "application/octet-stream";
  }

  return EXTENSION_TO_MIME[ext] ?? "application/octet-stream";
}

/**
 * Check if a MIME type is a text type (safe to display as text).
 */
export function isTextMimeType(mimeType: string): boolean {
  return (
    mimeType.startsWith("text/") ||
    mimeType === "application/json" ||
    mimeType === "application/xml" ||
    mimeType === "application/yaml" ||
    mimeType === "application/toml" ||
    mimeType === "application/sql" ||
    mimeType === "application/x-sh" ||
    mimeType === "application/x-powershell"
  );
}

/**
 * Check if a MIME type is an image type.
 */
export function isImageMimeType(mimeType: string): boolean {
  return mimeType.startsWith("image/");
}

/**
 * Check if a MIME type is a video type.
 */
export function isVideoMimeType(mimeType: string): boolean {
  return mimeType.startsWith("video/");
}

/**
 * Check if a MIME type is an audio type.
 */
export function isAudioMimeType(mimeType: string): boolean {
  return mimeType.startsWith("audio/");
}
