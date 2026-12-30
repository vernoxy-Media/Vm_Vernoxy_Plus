import tailwindcss from 'tailwindcss';
import autoprefixer from 'autoprefixer';
import screenScale from './postcss-screen-scale.js';

export default {
  plugins: [tailwindcss(), autoprefixer(), screenScale()],
};
