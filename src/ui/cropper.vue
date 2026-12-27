<template>
	<var-overlay
		v-if = 'page.show'
		:show = 'page.show'
		@update:show = '!$event && page.cancel()'
	>
		<div class = 'overlay-content'>
			<div>
				<img
					v-if = 'page.src'
					ref = 'image'
					:src = 'page.src'
				/>
			</div>
			<div
				:class = "{ 'reverse' : mainGame.get.system(KEYS.SETTING_CHK_SWAP_BUTTON) }"
			>
				<Button
					:content = 'mainGame.get.text(I18N_KEYS.CANCEL)'
					@click = 'page.cancel()'
				/>
				<Button
					:content = 'mainGame.get.text(I18N_KEYS.CONFIRM)'
					@click = 'page.confirm()'
				/>
			</div>
		</div>
	</var-overlay>
</template>
<script setup lang = 'ts'>
	import { nextTick, onBeforeUnmount, reactive, useTemplateRef } from 'vue';
	import Cropper from 'cropperjs';
	import 'cropperjs/dist/cropper.css';

	import mainGame from '@/script/game';
	import { KEYS } from '@/script/constant';
	import { I18N_KEYS } from '@/script/language/i18n';

	import Button from './button.vue';

	const image = useTemplateRef<HTMLImageElement>('image');
	let request : number = 0;

	const page = reactive({
		show : false,
		src : undefined as undefined | string,
		cropper : undefined as Cropper | undefined,
		init : async function (file : string | Blob) : Promise<void> {
			this.finish();
			const current : number = request;
			const src : string = await (async () : Promise<string> => {
				if (file instanceof Blob)
					return URL.createObjectURL(file);
				else if (__ANDROID__) {
					const { readFile } = await import('@tauri-apps/plugin-fs');
					const buffer = await readFile(file as string);
					return URL.createObjectURL(new Blob([buffer]));
				} else {
					const { convertFileSrc } = await import('@tauri-apps/api/core');
					return convertFileSrc(file as string);
				}
			})();
			if (current !== request) {
				if (src.startsWith('blob:'))
					URL.revokeObjectURL(src);
				return;
			}
			page.src = src;
			page.show = true;
			await nextTick();
			if (current !== request)
				return;
			try {
				this.cropper = new Cropper(image.value!, {
					viewMode : 1,
					dragMode : 'crop',
					aspectRatio : NaN,
					autoCropArea : 1,
					background : false,
					modal : false,
					responsive : true,
					movable : true,
					zoomable : true,
					rotatable : true,
					cropBoxMovable : true,
					cropBoxResizable : true,
					toggleDragModeOnDblclick : false
				});
			} catch (error) {
				this.finish();
				throw error;
			}
		},
		confirm : function () : void {
			const canvas : HTMLCanvasElement | undefined = this.cropper?.getCroppedCanvas();
			if (!canvas)
				return;
			this.finish();
			canvas.toBlob((blob : Blob | null) => {
				emit('confirm', blob);
			}, 'image/png');
		},
		cancel : function () : void {
			this.finish();
			emit('confirm', null);
		},
		finish : function () : void {
			request ++;
			this.show = false;
			this.cropper?.destroy();
			this.cropper = undefined;
			if (this.src?.startsWith('blob:'))
				URL.revokeObjectURL(this.src);
			this.src = undefined;
		}
	});

	onBeforeUnmount(() : void => page.finish());

	const emit = defineEmits<{
		confirm : [blob : Blob | null];
	}>();

	defineExpose({
		init : (file : string | Blob) : Promise<void> => page.init(file)
	});
</script>
<style scoped lang = 'scss'>
	.var-overlay {
		width: 100%;
		height: 100%;
		--overlay-background-color: transparent !important;
		.overlay-content {
			border: 1px white solid;
			background-color: rgba(0, 0, 0, 0.5);
			position: absolute;
			left: 50%;
			top: 50%;
			transform: translate(-50%, -50%);
			width: calc(var(--width) * 0.8);
			height: calc(var(--height) * 0.95);
			display: flex;
			flex-direction: column;
			justify-content: center;
			align-items: center;
			> div:first-child {
				width: 75%;
				height: 75%;
				> img {
					visibility: hidden;
				}
				:deep(.cropper-view-box) {
					outline: 2px solid #00e5ff;
					box-shadow:
						0 0 0 3px #000,
						0 0 10px 4px rgba(0, 229, 255, 0.6);
				}

				:deep(.cropper-point) {
					background-color: white;
					opacity: 1;
					box-shadow:
						0 0 0 1px #00e5ff,
						0 0 6px 2px #00e5ff;
				}
			}
			> div:last-child {
				width: 50%;
				display: flex;
				justify-content: space-between;
				[media = 'mobile'] & {
					margin-top: 50px;
				}
				[media = 'pc'] & {
					margin-top: 10px;
				}
				&.reverse {
					flex-direction: row-reverse;
				}
			}
		}
	}
</style>
