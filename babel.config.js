module.exports = api => {
  // Sous Jest, le vrai .env ne doit pas entrer dans le code testé : `@env` vient de __mocks__/@env.js.
  const isTest = api.env('test');
  return {
    presets: ['module:@react-native/babel-preset'],
    plugins: [
      // zod v4 utilise `export * as …`, non transformé par le preset RN.
      '@babel/plugin-transform-export-namespace-from',
      ...(isTest
        ? []
        : [
            [
              'module:react-native-dotenv',
              {
                moduleName: '@env',
                path: '.env',
                safe: false,
                allowUndefined: true,
              },
            ],
          ]),
      [
        'module-resolver',
        {
          root: ['./src'],
          extensions: ['.ios.js', '.android.js', '.js', '.ts', '.tsx', '.json'],
          alias: {
            '@': './src',
          },
        },
      ],
    ],
  };
};
