const config = {
  projectName: 'yuqiuba',
  date: '2026-05-05',
  designWidth: 750,
  deviceRatio: {
    640: 2.34 / 2,
    750: 1,
    828: 1.81 / 2,
  },
  sourceRoot: 'src',
  outputRoot: 'dist',
  plugins: ['@tarojs/plugin-platform-weapp', '@tarojs/plugin-platform-h5'],
  defineConstants: {},
  copy: {
    patterns: [
      { from: 'src/assets/images/', to: 'dist/assets/images/' },
      { from: 'src/assets/icons/', to: 'dist/assets/icons/' },
    ],
    options: {},
  },
  framework: 'react',
  compiler: 'webpack5',
  mini: {
    postcss: {
      pxtransform: { enable: true, config: {} },
      cssModules: { enable: false, config: { namingPattern: 'module', generateScopedName: '[name]__[local]___[hash:base64:5]' } },
    },
  },
  h5: {
    publicPath: '/',
    staticDirectory: 'static',
    router: {
      mode: 'browser',
    },
    devServer: {
      port: 10086,
      host: 'localhost',
    },
    postcss: {
      autoprefixer: { enable: true, config: {} },
    },
  },
}

export default config
