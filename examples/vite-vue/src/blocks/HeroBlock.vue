<script setup lang="ts">
import { bbBlock, bbField } from "@bgunnarsson/binbraco-vue";
import type { Item, Media } from "../delivery.js";

defineProps<{ block: Item<{ eyebrow?: string; heading?: string; lead?: string; image?: Media }> }>();
</script>

<template>
  <section v-bind="bbBlock(block)" class="hero">
    <div class="hero__text">
      <p v-bind="bbField('eyebrow', block)" class="hero__eyebrow">{{ block.properties.eyebrow }}</p>
      <h1 v-bind="bbField('heading', block)">{{ block.properties.heading }}</h1>
      <p v-bind="bbField('lead', block)" class="lead">{{ block.properties.lead }}</p>
    </div>
    <img v-if="block.properties.image?.[0]" v-bind="bbField('image', block)" class="hero__image" :src="block.properties.image[0].url" alt="" />
  </section>
</template>
