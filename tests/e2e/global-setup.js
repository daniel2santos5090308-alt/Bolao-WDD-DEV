// Aquece o Vite antes dos testes: a primeira abertura do app compila todos os
// modulos e, com 4 navegadores ao mesmo tempo, os primeiros testes estouravam
// o tempo. Abre o app uma vez (sem Supabase) e espera tudo carregar.
const { chromium } = require('@playwright/test');

module.exports = async (config) => {
  const baseURL = config.projects[0]?.use?.baseURL;
  if (!baseURL || process.env.E2E_BASE_URL) return;
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.goto(baseURL, { waitUntil: 'networkidle', timeout: 120000 });
  } catch (err) {
    console.warn('Aquecimento do Vite falhou (os testes seguem):', err.message);
  } finally {
    await browser.close();
  }
};
