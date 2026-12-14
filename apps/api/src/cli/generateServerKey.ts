import { loadConfig } from "../config.js";
import { createServerKeyFile } from "../services/serverKey.js";

// Creates the server signing key at SERVER_SIGNING_KEY_PATH. Run it once per
// deployment. It never replaces a key, and it prints the key id only.
const path = loadConfig().serverSigningKeyPath;
const key = createServerKeyFile(path);
console.log(`Server signing key written to ${path}`);
console.log(`server_key_id ${key.keyId}`);
console.log(
  "Keep the file out of git and out of backups that others can read. The API registers the public key when it starts.",
);
