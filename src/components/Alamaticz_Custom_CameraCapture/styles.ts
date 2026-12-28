import { defaultThemeProp, type themeDefinition } from '@pega/cosmos-react-core';
import styled, { css } from 'styled-components';

const StyledCameraCapture = styled.div(({ theme }: { theme: typeof themeDefinition }) => {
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

    .text-stage {
      cursor: crosshair;
      touch-action: none;
    }

    .text-stage:focus-visible,
    .crop-box:focus-visible {
      outline: 0.1875rem solid ${accent};
      outline-offset: 0.125rem;
    }

    .stage:has(.crop-box) {
      overflow: hidden;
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
  `;
});

// Keeps the styles working where the page does not provide a theme
StyledCameraCapture.defaultProps = defaultThemeProp;

export default StyledCameraCapture;
