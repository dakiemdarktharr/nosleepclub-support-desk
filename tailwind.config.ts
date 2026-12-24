import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        ink: "#202124",
        paper: "#e8ebed",
        line: "#d3d8dc",
        accent: "#ad390d",
        muted: "#555b63",
        good: "#1d6b45",
        bad: "#b42318",
      },
      boxShadow: {
        card: "0 4px 24px #20212408",
      },
    },
  },
  plugins: [],
};

export default config;
