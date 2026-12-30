const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);

// The shared tokens are outside this folder, so Metro has to watch them too.
config.watchFolders = [path.join(__dirname, "../packages/tokens")];

module.exports = config;
