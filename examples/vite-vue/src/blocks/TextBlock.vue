<script setup lang="ts">
import { bbBlock, bbField } from "@bgunnarsson/binbraco-vue";
import type { Item } from "../delivery.js";

/** The body is rich text, which a headless page cannot edit in place, so a click on it opens the form. */
defineProps<{ block: Item<{ heading?: string; body?: { markup: string } | null }> }>();
</script>

<template>
  <section v-bind="bbBlock(block)" class="section section--text">
    <h2 v-if="block.properties.heading" v-bind="bbField('heading', block)">{{ block.properties.heading }}</h2>
    <div v-bind="bbField('body', block)" v-html="block.properties.body?.markup ?? ''" />
  </section>
</template>
