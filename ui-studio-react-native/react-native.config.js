module.exports = {
  dependency: {
    platforms: {
      ios: {
        podspecPath: "./ios/OrrenAttestation.podspec",
      },
      android: {
        sourceDir: "./android",
        packageImportPath: "import sh.orren.uistudio.OrrenAttestationPackage;",
        packageInstance: "new OrrenAttestationPackage()",
      },
    },
  },
};
