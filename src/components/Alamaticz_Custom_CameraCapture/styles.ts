import { defaultThemeProp, type themeDefinition } from '@pega/cosmos-react-core';
import styled, { css } from 'styled-components';
import type { ButtonLook, Look } from './appearance';

/** Pega's own button styles stay in place for every value that is not set */
const getButtonStyles = (selector: string, look: ButtonLook | null) =>
  look &&
  css`
    && ${selector} {
      ${look.background && `background-color: ${look.background}; border-color: ${look.background};`}
      ${look.text && `color: ${look.text};`}
    }

    && ${selector}:hover, && ${selector}:active {
      ${look.hover && `background-color: ${look.hover}; border-color: ${look.hover};`}
      ${look.text && `color: ${look.text};`}
    }
  `;

const LAYOUTS = { start: 'flex-start', center: 'center', end: 'flex-end', stretch: 'stretch' };

type Palette = (typeof themeDefinition)['base']['palette'];

const getLookStyles = (look: Look, { 'border-line': line, 'foreground-color': text }: Palette) => css`
  ${
    look.font &&
    css`
      && * {
        font-family: ${look.font};
      }
    `
  }

  ${
    look.fontSize &&
    css`
      && legend,
      && .frame * {
        font-size: ${look.fontSize};
      }
    `
  }

  ${
    look.textColor &&
    css`
      && .frame,
      && .frame :is(p, span, label, dt, dd, div):not(button *) {
        color: ${look.textColor};
      }

      /* The file box keeps its own background, so it also keeps the theme's text color */
      && .frame div:has(> input[type='file']),
      && .frame div:has(> input[type='file']) :is(span, label, div):not(button *) {
        color: ${text};
      }
    `
  }

  ${
    (look.border || look.background) &&
    css`
      .frame {
        box-sizing: border-box;
        padding: 1rem;
        border-radius: ${look.radius}px;
        background-color: ${look.background ?? 'transparent'};
        border: ${look.border ? `${look.border.width}px ${look.border.style} ${look.border.color ?? line}` : '0'};
      }
    `
  }

  ${
    look.buttonRadius &&
    css`
      && .buttons button {
        border-radius: ${look.buttonRadius};
      }
    `
  }

  && .buttons {
    justify-content: ${LAYOUTS[look.buttonLayout]};
  }

  ${
    look.buttonLayout === 'stretch' &&
    css`
      && .buttons button {
        flex: 1 1 10rem;
      }
    `
  }

  ${getButtonStyles('.buttons button[data-look="main"]', look.main)}
  ${getButtonStyles('.buttons button:not([data-look="main"])', look.other)}
`;

type StyledProps = { theme: typeof themeDefinition; $look: Look };

const StyledCameraCapture = styled.div(({ theme, $look }: StyledProps) => {
  const accent = theme.base.palette['brand-primary'];
  const line = theme.base.palette['border-line'];

  return css`
    width: 100%;

    .panel:focus {
      outline: none;
    }

    .buttons {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.5rem;
    }

    /* The gap replaces the button's own margin, which would indent wrapped buttons */
    && .buttons button {
      margin-inline-start: 0;
    }

    .camera-video {
      display: block;
      width: 100%;
      max-height: 70vh;
      object-fit: contain;
      background: #000000;
      border-radius: 0.5rem;
    }

    .preview {
      display: block;

      /* A flex parent would stretch the image out of shape */
      align-self: flex-start;
      width: auto;
      height: auto;
      max-width: 100%;
      max-height: 60vh;
      border: 0.0625rem solid ${line};
    }

    .stage {
      position: relative;
      width: fit-content;
      max-width: 100%;
      user-select: none;
    }

    .stage .preview {
      border: 0;
    }

    .text-stage,
    .mark-stage {
      cursor: crosshair;
      touch-action: none;
    }

    .text-stage:focus-visible,
    .crop-box:focus-visible {
      outline: 0.1875rem solid ${accent};
      outline-offset: 0.125rem;
    }

    .stage:has(.crop-box),
    .mark-stage {
      overflow: hidden;
    }

    .mark-stage:focus {
      outline: none;
    }

    .mark {
      position: absolute;
      box-sizing: border-box;
      cursor: move;
    }

    /* Makes a thin arrow or small area easier to pick up */
    .mark::before {
      content: '';
      position: absolute;
      inset: -0.75rem;
    }

    .mark-selected {
      outline: 0.125rem dashed #ffffff;
      box-shadow: 0 0 0 0.1875rem #000000;
    }

    .mark:focus-visible {
      outline: 0.1875rem solid ${accent};
      outline-offset: 0.125rem;
    }

    .handle {
      position: absolute;
      box-sizing: border-box;
      width: 1.75rem;
      height: 1.75rem;
      border: 0.5rem solid transparent;
      border-radius: 50%;
      background: #ffffff content-box;
      filter: drop-shadow(0 0 0.125rem #000000);
      cursor: crosshair;
    }

    .notice {
      padding: 0.5rem 0.75rem;
      border-inline-start: 0.25rem solid #b35c00;
      background: #fff4e5;
    }

    .notice p {
      margin: 0 0 0.5rem;
    }

    && .frame .notice,
    && .frame .notice :not(button, button *) {
      color: #1f1f1f;
    }

    /* A long code from a QR code must not widen the form */
    dd {
      overflow-wrap: anywhere;
    }

    .crop-box {
      position: absolute;
      box-sizing: border-box;
      border: 0.125rem solid #ffffff;
      box-shadow:
        0 0 0 0.0625rem #000000,
        0 0 0 200rem rgba(0, 0, 0, 0.55);
      cursor: move;
      touch-action: none;
    }

    .corner {
      position: absolute;
      width: 1.75rem;
      height: 1.75rem;
      border: 0.25rem solid #ffffff;
      filter: drop-shadow(0 0 0.0625rem #000000);
    }

    .corner-nw {
      top: 0;
      left: 0;
      border-width: 0.25rem 0 0 0.25rem;
      cursor: nwse-resize;
    }

    .corner-ne {
      top: 0;
      right: 0;
      border-width: 0.25rem 0.25rem 0 0;
      cursor: nesw-resize;
    }

    .corner-sw {
      bottom: 0;
      left: 0;
      border-width: 0 0 0.25rem 0.25rem;
      cursor: nesw-resize;
    }

    .corner-se {
      bottom: 0;
      right: 0;
      border-width: 0 0.25rem 0.25rem 0;
      cursor: nwse-resize;
    }

    .sliders {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr));
      gap: 0.5rem 1rem;
    }

    .sliders label {
      display: flex;
      flex-direction: column;
    }

    .sliders input {
      min-height: 1.5rem;
      accent-color: ${accent};
    }

    ${getLookStyles($look, theme.base.palette)}
  `;
});

// Keeps the styles working where the page does not provide a theme
StyledCameraCapture.defaultProps = defaultThemeProp;

export default StyledCameraCapture;
