import { type YGOPicRecognizer } from 'ygopic-best';

import Deck from './deck';

import invoke from '@/script/invoke';
import mainGame from '@/script/game';

class Pic_Recognizer {
	private recognizer ?: YGOPicRecognizer;
	init = async (hash : ArrayBuffer) : Promise<void> => {
		if (__YOLO__) {
		if (this.recognizer) return;
			const [
				{ createYGOPicRecognizer },
				{ default : WASM_URL },
				{ default : MODEL_URL }
			] = await Promise.all([
				import('ygopic-best'),
				import('ygopic-best/core-wasm/core_wasm_bg.wasm?url'),
				import('ygopic-best/onnx?url')
			])
			this.recognizer = await createYGOPicRecognizer({
				modelUrl : MODEL_URL,
				hashDb : hash,
				wasmPath : WASM_URL,
				ortNumThreads : 1
			});
		}
	};

	on = async (file : Blob) : Promise<Deck> => {
		const deck = new Deck({
			main : [],
			side : [],
			extra : [],
			name : ''
		});
		deck.is_new();
		let path : string | undefined = undefined;
		try {
			if (!this.recognizer)
				throw 'recognizer init error';

			path = URL.createObjectURL(file);
			const img = new Image();
			img.crossOrigin = 'anonymous';
			await new Promise<void>((resolve, reject) => {
				img.onload = () => resolve();
				img.onerror = () => reject('img load failed');
				img.src = path!;
			});

			const result = (await this.recognizer.recognizeImage(img, {
				includeArtworkUrl: true
			}))
			const cards = result
				.map(i => i.matches[0]?.id)
				.filter(i => i);
			for (const id of cards) {
				const c = mainGame.get.card(id);
				if (!c.id)
					continue;
				(c.is_ex() ? deck.extra : deck.main)
					.push(id);
			}
		} catch (e) {
			await invoke.log.write(e);
		} finally {
			if (path)
				URL.revokeObjectURL(path);
		}
		return deck;
	}
};

const recognizer = new Pic_Recognizer();
export default recognizer;