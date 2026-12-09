import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Inspire Associates Management",
    short_name: "Inspire",
    description: "Inspire Associates — Staff Attendance, Breaks, Tasks, Leaves & Assets",
    start_url: "/app",
    display: "standalone",
    background_color: "#edf2f9",
    theme_color: "#1b2a80",
    orientation: "portrait",
    icons: [
      {
        src: "/logo.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
    ],
  };
}
