import { colors } from "./tokens";

// The row of trees from the Home screen, as SVG text so that both apps can draw
// it. It is decoration: never place text or controls on top of it.
export const illustrationSize = { width: 358, height: 112 };

export const illustration = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 358 112" fill="none" preserveAspectRatio="xMidYMax slice">
  <path d="M0 0H358V112H0Z" fill="${colors.greenPale}"/>
  <path d="M0 75.8C60 67.0 120 66.3 180 69.3S300 72.3 358 66.2V112H0Z" fill="#E0EBE2"/>
  <path d="M0 84.7C70 78.0 130 78.3 200 81.3S300 85.0 358 79.0V112H0Z" fill="#D3E5DA"/>
  <path d="M0 93.2C70 89.5 140 89.5 200 91.0S290 94.0 358 92.2V112H0Z" fill="#C1D9C9"/>
  <path d="M23.3 55.7V93.8" stroke="#587B6B" stroke-width="1.7" stroke-linecap="round"/>
  <ellipse cx="23.3" cy="48.8" rx="8.2" ry="16.3" fill="#A9C8B5"/>
  <ellipse cx="23.3" cy="40.7" rx="4.5" ry="5.2" fill="#B4D1C0"/>
  <path d="M55.5 65.7V94.8" stroke="#769482" stroke-width="1.6" stroke-linecap="round"/>
  <ellipse cx="55.5" cy="57.0" rx="10.0" ry="11.2" fill="#BDD8C8"/>
  <ellipse cx="55.5" cy="57.0" rx="6.3" ry="7.2" fill="none" stroke="#8CA998" stroke-width="0.9" stroke-dasharray="2 2"/>
  <path d="M96.7 57.3V95.8" stroke="#4A705E" stroke-width="2.2" stroke-linecap="round"/>
  <ellipse cx="96.7" cy="38.7" rx="17.8" ry="21.5" fill="#88B095"/>
  <ellipse cx="88.7" cy="33.7" rx="11.7" ry="14.3" fill="#9DC5AF"/>
  <ellipse cx="105.7" cy="35.7" rx="8.8" ry="11.3" fill="#A0C6B0" fill-opacity="0.9"/>
  <path d="M139.7 64.0V95.8" stroke="#769482" stroke-width="1.6" stroke-linecap="round"/>
  <ellipse cx="139.7" cy="55.0" rx="10.0" ry="11.3" fill="#B6D2C2"/>
  <path d="M180.8 72.3V94.8" stroke="#769482" stroke-width="1.5" stroke-linecap="round"/>
  <ellipse cx="180.8" cy="63.2" rx="7.2" ry="11.3" fill="#C3DCCE"/>
  <path d="M230.8 52.3V95.8" stroke="#466857" stroke-width="2.4" stroke-linecap="round"/>
  <ellipse cx="231.0" cy="32.5" rx="19.7" ry="22.5" fill="#7DA88D"/>
  <ellipse cx="222.8" cy="27.5" rx="13.3" ry="15.3" fill="#95BFA9"/>
  <ellipse cx="239.8" cy="30.7" rx="10.7" ry="12.3" fill="#A3C7B0" fill-opacity="0.9"/>
  <path d="M277.5 62.3V95.8" stroke="#769482" stroke-width="1.6" stroke-linecap="round"/>
  <ellipse cx="277.5" cy="50.8" rx="11.7" ry="13.3" fill="#A3C6B1"/>
  <ellipse cx="277.5" cy="50.8" rx="7.2" ry="8.2" fill="none" stroke="#8CA998" stroke-width="0.9" stroke-dasharray="2 2"/>
  <path d="M320.5 67.3V95.8" stroke="#769482" stroke-width="1.6" stroke-linecap="round"/>
  <ellipse cx="320.5" cy="55.0" rx="10.0" ry="14.3" fill="#B6D3C2"/>
  <ellipse cx="343.7" cy="63.2" rx="7.2" ry="10.2" fill="#B2D0BD"/>
</svg>`;

// Large leaves at the sides of a long list, behind the cards.
export const leavesSize = { width: 60, height: 1640 };

export const leavesLeft = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 1640" fill="none">
  <ellipse cx="-4" cy="162" rx="53" ry="149" fill="${colors.leafPale}"/>
  <ellipse cx="14" cy="123" rx="23" ry="35" fill="${colors.leaf}"/>
  <path d="M15.5 138V210" stroke="${colors.leaf}" stroke-width="1.5"/>
  <ellipse cx="-20" cy="506" rx="64" ry="205" fill="${colors.leafPale}"/>
  <ellipse cx="-24" cy="1212" rx="70" ry="280" fill="${colors.leafPale}"/>
</svg>`;

export const leavesRight = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 1640" fill="none">
  <ellipse cx="80" cy="340" rx="66" ry="205" fill="${colors.leafPale}"/>
  <ellipse cx="84" cy="725" rx="72" ry="195" fill="${colors.leafPale}"/>
  <ellipse cx="48" cy="558" rx="22" ry="38" fill="${colors.leaf}"/>
  <path d="M45 578V655" stroke="${colors.leaf}" stroke-width="1.5"/>
  <ellipse cx="82" cy="1390" rx="70" ry="260" fill="${colors.leafPale}"/>
</svg>`;
