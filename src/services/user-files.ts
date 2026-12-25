/** Where the user's files live on disk, next to the database. */
import path from "node:path";

type Config = { DATABASE_URL: string; IMAGE_DIR: string; ATTACHMENT_DIR: string };

function dirOf(config: Config, configured: string, name: string): string {
  return path.resolve(configured || path.join(path.dirname(config.DATABASE_URL.replace("file:", "")), name));
}

export function imageDirOf(config: Config): string {
  return dirOf(config, config.IMAGE_DIR, "images");
}

export function attachmentDirOf(config: Config): string {
  return dirOf(config, config.ATTACHMENT_DIR, "attachments");
}

/**
 * Every directory of user files. The backup copies each one to `files/<directory name>`, so a new directory
 * belongs in this list and needs a name of its own. Its files must never change once written.
 */
export function userFileDirs(config: Config): string[] {
  return [imageDirOf(config), attachmentDirOf(config)];
}

/**
 * The image store prunes its directory and the backup tells directories apart by name, so the two must not
 * contain each other or share a name. A configuration that does stops the server.
 */
export function assertSeparateFileDirs(config: Config): void {
  const images = imageDirOf(config);
  const attachments = attachmentDirOf(config);
  const contains = (outer: string, inner: string) => `${inner}${path.sep}`.startsWith(`${outer}${path.sep}`);
  if (path.basename(images) === path.basename(attachments) || contains(images, attachments) || contains(attachments, images)) {
    throw new Error("Invalid ATTACHMENT_DIR: it must be outside IMAGE_DIR and have a different directory name");
  }
}
