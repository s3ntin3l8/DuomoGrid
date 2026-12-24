/** Where the user's files live on disk, next to the database. */
import path from "node:path";

type Config = { DATABASE_URL: string; IMAGE_DIR: string };

export function imageDirOf(config: Config): string {
  const dir = config.IMAGE_DIR || path.join(path.dirname(config.DATABASE_URL.replace("file:", "")), "images");
  return path.resolve(dir);
}

/**
 * Every directory of user files. The backup copies each one to `files/<directory name>`, so a new directory
 * belongs in this list and needs a name of its own. Its files must never change once written.
 */
export function userFileDirs(config: Config): string[] {
  return [imageDirOf(config)];
}
