// Entry serverless untuk Vercel — meneruskan semua request ke Express app
const { app, ready } = require("../server");

module.exports = async (req, res) => {
  await ready;
  app(req, res);
};
