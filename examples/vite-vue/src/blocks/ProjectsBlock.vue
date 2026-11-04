<script setup lang="ts">
import { bbBlock, bbField } from "@bgunnarsson/binbraco-vue";
import { fetchItems, usePublished, type Item } from "../delivery.js";
import ProjectGrid from "../ProjectGrid.vue";

/** The projects shown are published content, like the Razor view's. */
defineProps<{ block: Item<{ heading?: string }> }>();

const projects = usePublished((signal) => fetchItems("fetch=descendants:/&filter=contentType:project&take=3", signal));
</script>

<template>
  <section v-bind="bbBlock(block)" class="section">
    <h2 v-bind="bbField('heading', block)">{{ block.properties.heading }}</h2>
    <ProjectGrid :projects="projects" />
  </section>
</template>
