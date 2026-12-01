import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        primary: {
          900: "#0B3D2E",
          700: "#0F5132",
          500: "#1B7F5C",
          300: "#6CC4A1",
          100: "#E8F5EE",
        },
        gold: "#8F6E0B",
        "gold-light": "#FDF8E7",
        success: "#1B7F5C",
        warning: "#D97706",
        error: "#DC2626",
        info: "#0284C7",
        surface: {
          DEFAULT: "#FFFFFF",
          canvas: "#F7FAF8",
          raised: "#FFFFFF",
          high: "#E8F5EE",
          night: "#12231D",
          "night-canvas": "#0A1512",
          "night-high": "#1A3229",
          paper: "#FFFDF5",
          "night-paper": "#19251E",
        },
        ink: {
          DEFAULT: "#0B1F17",
          muted: "#5B6F66",
          night: "#EAF3EE",
          "night-muted": "#8FAAA0",
        },
        outline: {
          DEFAULT: "#DCE7E1",
          strong: "#BACFC4",
          night: "#26483C",
          "night-strong": "#365E4F",
        },
      },
      fontFamily: {
        sans: ["IBM Plex Sans Arabic", "sans-serif"],
        quran: ["Amiri", "serif"],
        amiri: ["Amiri", "serif"],
        brand: ["Aref Ruqaa", "Amiri", "serif"],
      },
      borderRadius: {
        sm: "6px",
        DEFAULT: "10px",
        md: "14px",
        lg: "18px",
        xl: "24px",
        full: "9999px",
      },
      boxShadow: {
        calm: "0 4px 20px -2px rgba(11, 61, 46, 0.05)",
      },
    },
  },
  plugins: [],
};

export default config;
