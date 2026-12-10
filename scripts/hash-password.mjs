import { hash } from "bcryptjs";

const password = process.argv[2];
if (!password || password.length < 12) {
  console.error("Usage: npm run auth:hash -- \"a password of at least 12 characters\"");
  process.exit(1);
}

const hashed = await hash(password, 12);
console.log(`ADMIN_PASSWORD_HASH=base64:${Buffer.from(hashed).toString("base64")}`);
