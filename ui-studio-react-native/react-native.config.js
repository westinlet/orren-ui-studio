module.exports = {
  dependency: {
    platforms: {
      ios: {
        podspecPath: "./ios/OrrenAttestation.podspec",
      },
      android: {
        sourceDir: "./android",
        packageImportPath: "import so.orren.uistudio.OrrenAttestationPackage;",
        packageInstance: "new OrrenAttestationPackage()",
      },
    },
  },
};
