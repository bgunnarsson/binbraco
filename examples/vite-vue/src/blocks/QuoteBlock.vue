<script setup lang="ts">
import { bbBlock, bbField } from "@bgunnarsson/binbraco-vue";
import type { Item } from "../delivery.js";

defineProps<{ block: Item<{ quote?: string; attribution?: string }> }>();
</script>

<template>
  <blockquote v-bind="bbBlock(block)" class="quote">
    <p v-bind="bbField('quote', block)">{{ block.properties.quote }}</p>
    <cite v-bind="bbField('attribution', block)">{{ block.properties.attribution }}</cite>
  </blockquote>
</template>
