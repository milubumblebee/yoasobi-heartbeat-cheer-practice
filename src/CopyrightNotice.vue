<script setup lang="ts">
import { computed } from 'vue';
import { useStorage } from '@vueuse/core';
import { ExternalLink } from 'lucide-vue-next';
import { links } from './player';

const email = 'ayuha406645@gmail.com';
const preference = useStorage('hb-copyright-language', '', undefined, {
  writeDefaults: false,
});
const ja = computed(() =>
  preference.value
    ? preference.value === 'ja'
    : /^ja(?:-|$)/i.test(navigator.language),
);
const sources = [
  [links[0], 'YOASOBI · YouTube', '官方 MV', '公式 MV'],
  [links[1], 'Piapro · yoasobi_staff', '合唱版', '合唱版'],
  [links[2], 'Piapro · yoasobi_staff', '純伴奏版', 'インスト版'],
  [
    'https://lrclib.net/api/get?artist_name=YOASOBI&track_name=HEART%20BEAT',
    'LRCLIB',
    '歌詞時間參考',
    '歌詞のタイミング',
  ],
  [
    'https://yoasouentw.com/#song/heart-beat',
    'YOASOBI 應援教室',
    '拍手時間參考',
    '手拍子のタイミング',
  ],
];
</script>

<template>
  <div class="credits" :lang="ja ? 'ja' : 'zh-Hant'">
    <div class="tabs">
      <button
        lang="zh-Hant"
        :aria-pressed="!ja"
        @click="preference = 'zh-Hant'"
      >
        繁體中文
      </button>
      <button lang="ja" :aria-pressed="ja" @click="preference = 'ja'">
        日本語
      </button>
    </div>
    <template v-if="ja">
      <h3>非公式ファン企画</h3>
      <p>
        台湾のファンが「HEART
        BEAT」の合唱と手拍子を練習するために制作した、無料・非営利のサイトです。YOASOBI、Ayase、ikura、所属事務所、レコード会社、公演主催者の公式企画ではなく、提携や推薦を受けていません。
      </p>
      <p>
        歌詞、楽曲、音源、映像などの権利は、それぞれの権利者に帰属します。サイトのソースコードが公開されていても、第三者の素材を自由に再利用できるわけではありません。
      </p>
      <p>
        座席図は台北公演のチケット販売用座席図を参考に描き直しました。パート分けや手拍子は練習用の目安です。当日は公式の案内と会場での指示に従ってください。
      </p>
    </template>
    <template v-else>
      <h3>非官方粉絲應援企劃</h3>
      <p>
        本站由台灣粉絲自主製作，免費提供《HEART
        BEAT》合唱與拍手練習，無營利目的。本站與
        YOASOBI、Ayase、ikura、經紀公司、唱片公司及演唱會主辦單位均無官方合作或背書關係。
      </p>
      <p>
        歌詞、樂曲、錄音、影像及其他素材的權利歸各權利人所有。專案公開原始碼不代表授權他人重用第三方素材。
      </p>
      <p>
        座位圖參考台北場售票座位圖重繪。聲部分配與拍手節奏僅供練習，演唱會當天請以官方公告及現場指示為準。
      </p>
    </template>
    <p>
      {{ ja
        ? '「中文空耳」は、日本語の発音を台湾華語の音に置き換えて当サイトで作成した、練習用の読み方ガイドです。'
        : '「中文空耳」由本站依日文歌詞，以台灣華語近似發音編寫，僅供跟唱練習。' }}
    </p>
    <h3>{{ ja ? '楽曲と参考資料' : '歌曲與素材來源' }}</h3>
    <p>
      HEART BEAT · {{ ja ? 'ユニット' : '團體' }} YOASOBI<br />
      {{ ja ? '作詞・作曲' : '詞曲' }} Ayase ·
      {{ ja ? '歌唱' : '主唱' }} ikura
    </p>
    <ul>
      <li v-for="[url, name, zh, jp] in sources" :key="url">
        <a :href="url" target="_blank" rel="noopener noreferrer"
          >{{ ja ? jp : zh }} · {{ name }} <ExternalLink aria-hidden="true"
        /></a>
      </li>
    </ul>
    <h3>{{ ja ? '権利者の皆様へ' : '權利人聯絡方式' }}</h3>
    <p>
      {{
        ja
          ? '掲載内容に関するお問い合わせは、該当箇所とご希望の対応をお知らせください。確認のうえ、修正・削除等に対応いたします。'
          : '如有權利疑慮，請告知涉及的內容及希望的處理方式。我們會儘速核對，並視情況修改或移除。'
      }}
    </p>
    <a class="contact" :href="'mailto:' + email"
      >{{ ja ? 'お問い合わせ' : '聯絡我' }} <ExternalLink aria-hidden="true"
    /></a>
  </div>
</template>

<style scoped>
.credits {
  display: grid;
  gap: 10px;
  overflow-wrap: anywhere;
}
h3 {
  font-size: 15px;
  margin: 6px 0 0;
}
.credits .tabs {
  margin: 0;
}
ul {
  margin: 0;
  list-style: none;
  padding: 0;
}
li + li {
  border-top: 1px solid var(--line);
}
a {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  min-height: 38px;
  text-decoration: none;
}
a:hover {
  text-decoration: underline;
}
a svg {
  width: 15px;
}
.contact {
  background: var(--wash);
  padding: 4px 12px;
  border-radius: 10px;
  justify-content: center;
  font-weight: 600;
}
</style>
