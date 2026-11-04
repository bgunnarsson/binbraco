<script setup lang="ts">
import type { Component } from "vue";
import CtaBlock from "./blocks/CtaBlock.vue";
import HeroBlock from "./blocks/HeroBlock.vue";
import ImageBlock from "./blocks/ImageBlock.vue";
import ProjectsBlock from "./blocks/ProjectsBlock.vue";
import QuoteBlock from "./blocks/QuoteBlock.vue";
import TextBlock from "./blocks/TextBlock.vue";
import type { BlockList } from "./delivery.js";

const BLOCKS: Record<string, Component> = { heroBlock: HeroBlock, textBlock: TextBlock, quoteBlock: QuoteBlock, ctaBlock: CtaBlock, imageBlock: ImageBlock, projectsBlock: ProjectsBlock };

defineProps<{ blocks?: BlockList }>();
</script>

<template>
  <div v-if="blocks?.items.length" class="umb-block-list">
    <template v-for="{ content } in blocks.items" :key="content.id">
      <component :is="BLOCKS[content.contentType]" v-if="BLOCKS[content.contentType]" :block="content" />
    </template>
  </div>
</template>
