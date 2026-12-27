import { z } from "zod";

export const contentText = (max: number) => z.string().trim().min(1).max(max).regex(/[\p{L}\p{N}]/u);
export const httpsUrl = z.string().trim().max(1024).regex(/^https:\/\//i).pipe(z.url({ protocol: /^https$/ }))
  .refine(value => {
    const url = new URL(value);
    return !url.username && !url.password;
  });
export const accountNumber = z.string().trim().max(32).regex(/^[\d -]+$/)
  .transform(value => value.replace(/\D/g, "")).pipe(z.string().min(6).max(22));
