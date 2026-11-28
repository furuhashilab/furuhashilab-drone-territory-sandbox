import tsEslint from "typescript-eslint";

export default tsEslint.config(
  { ignores: ["dist/**", "poc/**", "worker/**", "samples/**"] },
  ...tsEslint.configs.recommended,
);
