<script setup lang="ts">
import { bbBlock, bbField } from "@bgunnarsson/binbraco-vue";
import type { Item } from "../delivery.js";

defineProps<{ block: Item<{ heading?: string; buttonLabel?: string; buttonUrl?: string }> }>();
</script>

<template>
  <section v-bind="bbBlock(block)" class="cta">
    <h2 v-bind="bbField('heading', block)">{{ block.properties.heading }}</h2>
    <RouterLink v-bind="bbField('buttonLabel', block)" class="button" :to="block.properties.buttonUrl ?? '/'">{{ block.properties.buttonLabel }}</RouterLink>
  </section>
</template>
