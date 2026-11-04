import { connect, isPreview, type ContentQuery } from "@bgunnarsson/binbraco-client";
import {
  computed,
  defineComponent,
  inject,
  nextTick,
  onMounted,
  onUnmounted,
  provide,
  shallowRef,
  watch,
  type InjectionKey,
  type PropType,
  type Ref,
  type WatchSource,
} from "vue";

export { bbBlock, bbField } from "@bgunnarsson/binbraco-client";

export type BinbracoContent<T> = { preview: boolean; content?: T; error?: unknown };

const PreviewKey: InjectionKey<Readonly<Ref<BinbracoContent<unknown>>>> = Symbol("binbraco-preview");

/**
 * Connects the page to the Visual tab when it was loaded there with a ticket, and holds the draft.
 * It connects once mounted, so nothing is added to the page before Vue has rendered it.
 */
export const BinbracoPreview = defineComponent({
  name: "BinbracoPreview",
  props: {
    /** Where the CMS is served, such as `https://cms.example.is`. The preview endpoints are there. */
    cms: { type: String, required: true },
    query: { type: Object as PropType<ContentQuery>, default: undefined },
  },
  setup(props, { slots }) {
    const state = shallowRef<BinbracoContent<unknown>>({ preview: isPreview() });
    let stop: (() => void) | undefined;
    provide(PreviewKey, state);

    // A page connects once, with the props it first had.
    onMounted(() => {
      const preview = connect({ cms: props.cms, query: props.query });
      if (!preview) {
        return;
      }

      preview.ready.catch((error: unknown) => {
        state.value = { preview: true, error };
      });
      // The next tick settles once the DOM is patched, so the backoffice hears of the render only when the page shows it.
      stop = preview.onContentUpdated((content) => {
        state.value = { preview: true, content };
        return nextTick();
      });
    });
    onUnmounted(() => stop?.());

    return () => slots.default?.();
  },
});

/**
 * The page's content: the editor's draft in the Visual tab, otherwise what `load` returns, loaded
 * again when `deps` change. In preview, `load` is never called, whatever path the frame is on.
 */
export function useBinbracoContent<T>(load: (signal: AbortSignal) => Promise<T>, deps: Array<WatchSource> = []): Readonly<Ref<BinbracoContent<T>>> {
  const preview = inject(PreviewKey, shallowRef({ preview: false })) as Readonly<Ref<BinbracoContent<T>>>;
  const published = shallowRef<BinbracoContent<T>>({ preview: false });

  watch([() => preview.value.preview, ...deps], (_, __, onCleanup) => {
    if (preview.value.preview) {
      return;
    }

    const abort = new AbortController();
    onCleanup(() => abort.abort());
    const settle = (result: BinbracoContent<T>) => {
      if (!abort.signal.aborted) {
        published.value = result;
      }
    };
    load(abort.signal).then(
      (content) => settle({ preview: false, content }),
      (error: unknown) => settle({ preview: false, error }),
    );
  }, { immediate: true });

  return computed(() => (preview.value.preview ? preview.value : published.value));
}
