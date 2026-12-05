import { INITIAL_USERS } from "../mockData";
import { hashPassword } from "./utils";

export const DEFAULT_SEED_USERS = INITIAL_USERS.map((user) => ({
  ...user,
  password: user.password
    ? user.password.startsWith("$2b$")
      ? user.password
      : hashPassword(user.password)
    : hashPassword("password123"),
}));
