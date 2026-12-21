const api = process.env.COMPANY_API_ORIGIN ?? "http://127.0.0.1:4319";

export default {
  poweredByHeader: false,
  async rewrites() {
    return [{ source: "/api/public/:path*", destination: `${api}/api/public/:path*` }];
  },
};
