const api = process.env.COMPANY_API_ORIGIN ?? "http://127.0.0.1:4319";

export default {
  poweredByHeader: false,
  async rewrites() {
    return [
      { source: "/api/public/:path*", destination: `${api}/api/public/:path*` },
      { source: "/api/ai-express/:path*", destination: `${api}/api/ai-express/:path*` },
      { source: "/media/hero-me-light.gif", destination: `${api}/api/public/website-content/media/hero-light-gif` },
      { source: "/media/hero-me-dark.gif", destination: `${api}/api/public/website-content/media/hero-dark-gif` },
    ];
  },
};
