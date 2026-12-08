import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        primary: {
          900: "#0B3C49",
          700: "#135264",
          500: "#1F7488",
          300: "#E8B04A",
          100: "#E4EFF1",
        },
        gold: "#8A6212",
        "gold-light": "#F8EFD6",
        success: "#1F7488",
        warning: "#D97706",
        error: "#DC2626",
        info: "#0284C7",
        surface: {
          DEFAULT: "#FFFFFF",
          canvas: "#F8F2E2",
          raised: "#FFFFFF",
          high: "#E4EFF1",
          night: "#0E2A33",
          "night-canvas": "#071A20",
          "night-high": "#15404D",
          paper: "#FBF6E8",
          "night-paper": "#10303A",
        },
        ink: {
          DEFAULT: "#0B2229",
          muted: "#5E6B68",
          night: "#F3EBD6",
          "night-muted": "#9DB7BC",
        },
        outline: {
          DEFAULT: "#E3D8BC",
          strong: "#D2C49C",
          night: "#25505C",
          "night-strong": "#33697A",
        },
      },
      fontFamily: {
        sans: ["Noto Kufi Arabic", "sans-serif"],
        quran: ["Amiri", "serif"],
        qcf: ["Amiri", "serif"],
        amiri: ["Amiri", "serif"],
        brand: ["Aref Ruqaa", "Amiri", "serif"],
        messiri: ["El Messiri", "Amiri", "serif"],
        "sans-arabic": ["Noto Sans Arabic", "sans-serif"],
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
