import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import hi from './hi.json';
import en from './en.json';

i18n.use(initReactI18next).init({
  resources: {
    hi: { translation: hi },
    en: { translation: en },
  },
  lng: 'hi',
  fallbackLng: 'en',
  interpolation: {
    escapeValue: false,
  },
});

export default i18n;
