/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    qualities: [75, 100],
  },
  outputFileTracingIncludes: {
    '/api/register': [
      './public/images/Marathon/lion_international.jpeg',
      './public/images/Marathon/lions_club.jpeg',
      './public/images/Olympic_vision_logo_2.png',
    ],
    '/admin': [
      './public/images/Marathon/lion_international.jpeg',
      './public/images/Marathon/lions_club.jpeg',
      './public/images/Olympic_vision_logo_2.png',
    ],
  },
};

export default nextConfig;
