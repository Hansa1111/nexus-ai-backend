import bcrypt from "bcryptjs";
import { prisma } from "../../config/prisma";
import { AppError, signAccessToken } from "../../utils";
import { LoginInput, RegisterInput } from "./auth.schema";

const BCRYPT_SALT_ROUNDS = 12;

export const SAFE_USER_SELECT = {
  id: true,
  name: true,
  email: true,
  avatarUrl: true,
  createdAt: true,
} as const;

export interface SafeUser {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  createdAt: Date;
}

export interface AuthResponse {
  token: string;
  user: SafeUser;
}

export const registerUser = async (
  input: RegisterInput
): Promise<AuthResponse> => {
  const existingUser = await prisma.user.findUnique({
    where: { email: input.email },
    select: { id: true },
  });

  if (existingUser) {
    throw AppError.conflict("An account with this email already exists");
  }

  const passwordHash = await bcrypt.hash(input.password, BCRYPT_SALT_ROUNDS);

  const user = await prisma.user.create({
    data: {
      name: input.name,
      email: input.email,
      passwordHash,
      avatarUrl: input.avatarUrl ?? null,
    },
    select: SAFE_USER_SELECT,
  });

  const token = signAccessToken({
    sub: user.id,
    email: user.email,
    name: user.name,
  });

  return { token, user };
};

export const LOGIN_USER_SELECT = {
  id: true,
  name: true,
  email: true,
  passwordHash: true,
  avatarUrl: true,
  createdAt: true,
} as const;

export const loginUser = async (input: LoginInput): Promise<AuthResponse> => {
  const userRecord = await prisma.user.findUnique({
    where: { email: input.email },
    select: LOGIN_USER_SELECT,
  });

  if (!userRecord) {
    throw AppError.unauthorized("Invalid email or password");
  }

  const isPasswordValid = await bcrypt.compare(
    input.password,
    userRecord.passwordHash
  );

  if (!isPasswordValid) {
    throw AppError.unauthorized("Invalid email or password");
  }

  const { passwordHash: _passwordHash, ...user } = userRecord;

  const token = signAccessToken({
    sub: user.id,
    email: user.email,
    name: user.name,
  });

  return { token, user };
};

export const getCurrentUser = async (userId: string): Promise<SafeUser> => {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: SAFE_USER_SELECT,
  });

  if (!user) {
    throw AppError.notFound("User account not found");
  }

  return user;
};

