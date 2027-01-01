// Like the computers of SMKC, so that no test works only in UTC.
process.env.TZ = "Asia/Kolkata";

module.exports = {
  preset: "ts-jest",
  testEnvironment: "node",
  roots: ["<rootDir>/tests"],
};
