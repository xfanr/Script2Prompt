<template>
  <div class="shot-completion-prism" aria-hidden="true">
    <svg class="shot-completion-rays" viewBox="0 0 300 175" focusable="false">
      <defs>
        <radialGradient :id="`${id}-glow`" cx="100%" cy="100%" r="93%">
          <stop stop-color="var(--el-color-success)" stop-opacity=".68" />
          <stop offset=".48" stop-color="var(--el-color-success-light-5)" stop-opacity=".34" />
          <stop offset="1" stop-color="var(--el-color-success)" stop-opacity="0" />
        </radialGradient>
        <linearGradient :id="`${id}-green`" gradientUnits="userSpaceOnUse" x1="24" y1="25" x2="300" y2="172">
          <stop stop-color="var(--el-color-success)" stop-opacity="0" />
          <stop offset=".41" stop-color="var(--el-color-success-light-5)" stop-opacity=".2" />
          <stop offset=".76" stop-color="color-mix(in srgb, var(--el-color-success) 76%, #dbfe65)" stop-opacity=".76" />
          <stop offset="1" stop-color="var(--el-color-success)" />
        </linearGradient>
        <linearGradient :id="`${id}-teal`" gradientUnits="userSpaceOnUse" x1="13" y1="143" x2="300" y2="165">
          <stop stop-color="#4fd9be" stop-opacity="0" />
          <stop offset=".46" stop-color="#6ce6d3" stop-opacity=".24" />
          <stop offset=".84" stop-color="#31d6ce" stop-opacity=".86" />
          <stop offset="1" stop-color="#a8ef90" stop-opacity=".38" />
        </linearGradient>
        <linearGradient :id="`${id}-gold`" gradientUnits="userSpaceOnUse" x1="131" y1="2" x2="300" y2="172">
          <stop stop-color="#f8e999" stop-opacity="0" />
          <stop offset=".48" stop-color="#f6e683" stop-opacity=".22" />
          <stop offset=".81" stop-color="#f4f468" stop-opacity=".88" />
          <stop offset="1" stop-color="#c9f06e" stop-opacity=".53" />
        </linearGradient>
        <linearGradient :id="`${id}-shine`" gradientUnits="userSpaceOnUse" x1="22" y1="77" x2="300" y2="157">
          <stop stop-color="#fff" stop-opacity="0" />
          <stop offset=".39" stop-color="#fff" stop-opacity="0" />
          <stop offset=".83" stop-color="#f7ffe6" />
          <stop offset="1" stop-color="#fff" stop-opacity=".24" />
        </linearGradient>
        <filter :id="`${id}-bloom`" filterUnits="userSpaceOnUse" x="-32" y="-32" width="364" height="239">
          <feGaussianBlur stdDeviation="11" />
        </filter>
        <filter :id="`${id}-feather`" filterUnits="userSpaceOnUse" x="-32" y="-32" width="364" height="239">
          <feGaussianBlur stdDeviation="3.25" />
        </filter>
      </defs>
      <rect width="300" height="175" :fill="`url(#${id}-glow)`" />
      <g :filter="`url(#${id}-bloom)`">
        <path d="M116 0C219 18 286 76 300 143V175C276 111 222 51 116 0Z" :fill="`url(#${id}-gold)`" />
        <path d="M10 22C147 31 264 58 300 140V175C227 112 139 82 10 22Z" :fill="`url(#${id}-green)`" />
        <path d="M0 174C96 118 219 101 300 149V173C223 136 102 151 0 174Z" :fill="`url(#${id}-teal)`" />
        <path d="M56 175C158 132 235 129 300 156V175Z" :fill="`url(#${id}-green)`" />
      </g>
      <g :filter="`url(#${id}-feather)`">
        <path d="M117 3C215 24 275 70 301 151C271 97 218 49 117 3Z" :fill="`url(#${id}-gold)`" />
        <path d="M11 35C155 36 251 73 302 149C221 103 119 70 11 35Z" :fill="`url(#${id}-green)`" />
        <path d="M8 171C102 123 218 113 301 155V172C224 134 112 146 8 171Z" :fill="`url(#${id}-teal)`" />
        <path d="M64 175C161 143 240 130 302 162V175Z" :fill="`url(#${id}-green)`" />
        <path d="M8 171C102 123 218 113 301 155M64 175C161 143 240 130 302 162M11 35C155 36 251 73 302 149"
          :stroke="`url(#${id}-shine)`" stroke-width="4" fill="none" />
      </g>
      <path d="M8 171C102 123 218 113 301 155M64 175C161 143 240 130 302 162
               M11 35C155 36 251 73 302 149M117 3C215 24 275 70 301 151"
        :stroke="`url(#${id}-shine)`" stroke-width=".85" fill="none" />
    </svg>
    <span class="shot-completion-mark"><Check /></span>
  </div>
</template>

<script setup lang="ts">
import { useId } from 'vue'
import { Check } from '../icons'

const id = useId()
</script>

<style scoped>
.shot-completion-prism {
  position: absolute;
  inset-inline-end: 0;
  inset-block-end: 0;
  z-index: -1;
  inline-size: min(55%, 260px);
  pointer-events: none;
}

.shot-completion-rays {
  display: block;
  width: 92%;
  height: auto;
  margin-inline-start: auto;
  opacity: .25;
  mask-image: radial-gradient(ellipse 102% 102% at 100% 100%, #000 37%, #000d 60%, transparent 100%);
  transform-origin: 100% 100%;
}

.shot-completion-mark {
  position: absolute;
  inset-inline-end: 22px;
  inset-block-end: 12px;
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border: 1px solid #fffd;
  border-radius: 10px;
  background: linear-gradient(138deg, #fffe 3%, #fff9 46%, color-mix(in srgb, var(--el-color-success-light-7) 55%, transparent) 82%, #edffdacc);
  backdrop-filter: blur(5px);
  box-shadow: inset 0 0 7px #ffffffe0, 0 3px 10px color-mix(in srgb, var(--el-color-success-dark-2) 26%, transparent);
  color: var(--el-color-success-dark-2);
  font-size: 20px;
  transform: rotate(-9deg);
}

.shot-completion-enter-active { transition: opacity 280ms ease-out; }
.shot-completion-leave-active { transition: opacity 170ms ease-in; }
.shot-completion-enter-active .shot-completion-rays { transition: transform 280ms ease-out; }
.shot-completion-enter-active .shot-completion-mark { transition: opacity 190ms 70ms, transform 190ms 70ms ease-out; }
.shot-completion-enter-from,
.shot-completion-leave-to { opacity: 0; }
.shot-completion-enter-from .shot-completion-rays { transform: scale(.86); }
.shot-completion-enter-from .shot-completion-mark {
  opacity: 0;
  transform: translate(3px, 5px) scale(.86) rotate(-14deg);
}

@media (prefers-reduced-motion: reduce) {
  .shot-completion-enter-active,
  .shot-completion-leave-active,
  .shot-completion-enter-active .shot-completion-rays,
  .shot-completion-enter-active .shot-completion-mark {
    transition: none;
  }
}
</style>
