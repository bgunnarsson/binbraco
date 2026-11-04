<script setup lang="ts">
import { bbBlock, bbField } from "@bgunnarsson/binbraco-vue";
import type { Item, Media } from "../delivery.js";

/** The image is a CSS background, as in the Razor view, so the editor finds it on the page rather than by a marker. */
defineProps<{ block: Item<{ image?: Media; caption?: string }> }>();
</script>

<template>
  <figure v-bind="bbBlock(block)" class="figure">
    <!-- A template may not hold a style tag, so it is rendered as a component. -->
    <component :is="'style'">.image-block-{{ block.id }}::before { background-image: url("{{ block.properties.image?.[0]?.url ?? "" }}"); }</component>
    <div :class="`wide-image wide-image--background image-block-${block.id}`" />
    <figcaption v-bind="bbField('caption', block)">{{ block.properties.caption }}</figcaption>
  </figure>
</template>
