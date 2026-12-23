import { filmUrl } from '@/lib/film';
import { createDensityStyles } from '@/ui/density';
import { useState } from 'react';
import { useLinkPreviews } from '@/lib/linkPreview';
import { Image, Linking, Platform, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { fonts, Icon, useTheme } from '@/ui';
import { GENRE_LABEL, ORIGIN_LABEL, type WatchItem } from '@/lib/types';

/** previews: load — запросить данные сайтов, known — показать только уже полученные */
export function LinkCards({ urls, poster, onRemove, outlined, previews }: { outlined?: boolean; previews?: 'load' | 'known'; urls?: string[]; poster?: string; onRemove?: (url: string) => void }) {
  const styles = useStyles();
  const { c } = useTheme();
  const [failed, setFailed] = useState('');
  const [broken, setBroken] = useState('');
  const sites = useLinkPreviews(previews && urls ? urls : [], previews === 'load');
  return urls?.length ? (
    <View style={styles.stack}>
      {urls.map((url) => {
        const parsed = new URL(url);
        const host = parsed.hostname.replace(/^www\./, '');
        const film = host === 'kinopoisk.ru' && /^\/(film|series)\//.test(parsed.pathname);
        const search = host === 'kinopoisk.ru' && parsed.searchParams.has('kp_query');
        const site = previews ? sites.get(url) : null;
        const image = site?.image && site.image !== broken ? site.image : null;
        return (
          <View key={url} style={styles.item}>
          <Pressable accessibilityRole="link" accessibilityLabel={`Открыть ${url}`}
            onPress={() => { setFailed(''); void Linking.openURL(url).catch(() => setFailed(url)); }}
            style={({ pressed }) => [styles.row, outlined ? [styles.outlined, { backgroundColor: c.panel, borderColor: c.hair }] : { backgroundColor: c.alt }, { opacity: pressed ? 0.65 : 1 }]}>
            {poster && poster !== broken ? <Image source={{ uri: poster }} style={styles.poster} onError={() => setBroken(poster)} /> : null}
            {image ? <Image source={{ uri: image }} style={styles.siteImage} accessibilityIgnoresInvertColors onError={() => setBroken(image)} /> : null}
            <View style={styles.info}>
              <Text numberOfLines={1} style={[styles.host, outlined ? [styles.hostMono, { color: c.accent }] : { color: c.text }]}>{film || search ? 'Кинопоиск' : host}</Text>
              {site ? <Text numberOfLines={2} style={[styles.siteTitle, { color: c.text }]}>{site.title}</Text> : null}
              {site && failed !== url && !site.description ? null : <Text numberOfLines={site ? 2 : 1} style={[styles.path, site && styles.siteText, { color: failed === url ? c.red : c.muted }]}>
                {failed === url ? 'Не удалось открыть' : film ? 'Открыть карточку' : search ? 'Найти по названию' : site ? site.description : previews === 'load' ? 'Открыть сайт' : parsed.pathname + parsed.search}
              </Text>}
            </View>
            <Icon name="link" size={18} color={c.accent} />
          </Pressable>
          {onRemove ? (
            <Pressable accessibilityRole="button" accessibilityLabel={`Убрать ссылку ${host}`} onPress={() => onRemove(url)} style={styles.remove}>
              <Icon name="close" size={18} color={c.muted} />
            </Pressable>
          ) : null}
          </View>
        );
      })}
    </View>
  ) : null;
}

export const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Обрезка по границе слова, не длиннее max символов без многоточия. */
function shorten(text: string, max: number) {
  const cut = text.slice(0, max + 1).search(/\s\S*$/);
  return text.slice(0, cut > 0 ? cut : max).replace(/[\s.,;:—-]+$/, '') + '…';
}

/** Фильм в подробностях и в редакторе (editing: без названия и метаданных, постер меньше). */
export function FilmPreview({ item, editing = false }: { item: WatchItem; editing?: boolean }) {
  const styles = useStyles();
  const { c, dark } = useTheme();
  const { width } = useWindowDimensions();
  const [failed, setFailed] = useState('');
  const [broken, setBroken] = useState('');
  const [expanded, setExpanded] = useState('');

  const url = filmUrl(item);
  const poster = url && item.poster && item.poster !== broken ? item.poster : undefined;
  const rating = typeof item.rating === 'number' && item.rating > 0 ? item.rating.toFixed(1).replace('.', ',') : '';
  const genres = capitalize(item.genres.map((g) => GENRE_LABEL[g]).filter(Boolean).join(', ').toLowerCase());
  const meta = [item.year, genres].filter(Boolean).join(' · ');
  const origin = item.origin ? capitalize(ORIGIN_LABEL[item.origin]) : '';

  const description = item.description?.trim() ?? '';
  const long = description.length > (editing ? 105 : 225);
  const open = expanded === description;
  const hasHead = !editing || Boolean(url || rating);

  const headStyle = [styles.filmHead, width < 350 && styles.filmNarrow, editing && styles.filmEdit];
  const head = (
    <>
      {poster ? (
        <Image
          source={{ uri: poster }}
          style={editing ? styles.filmPosterEdit : width < 350 ? styles.filmPosterSmall : styles.filmPoster}
          onError={() => setBroken(poster)}
        />
      ) : null}
      <View style={[styles.filmInfo, !editing && styles.filmCaption]}>
        {editing ? null : (
          <>
            <Text style={[styles.filmTitle, { color: c.text }]}>
              {item.watchedAt ? <Text style={{ color: c.success }}>{'✓\u00A0'}</Text> : null}{item.title}
            </Text>
            {meta ? <Text style={[styles.filmMeta, { color: c.muted }]}>{meta}</Text> : null}
            {origin ? <Text style={[styles.filmMeta, { color: c.muted }]}>{origin}</Text> : null}
          </>
        )}
        {rating || url ? (
          <View style={[styles.filmSource, !editing && styles.filmSourceGap]}>
            {rating ? (
              <View style={[styles.filmRating, { backgroundColor: dark ? '#44331f' : '#f8e9ce' }]}>
                <Text style={[styles.filmRatingText, { color: dark ? '#ffcf8c' : '#814a09' }]}>{rating}</Text>
              </View>
            ) : null}
            {url ? (
              <View style={styles.filmLink}>
                <Text style={[styles.filmLinkText, { color: c.accent }]}>Кинопоиск</Text>
                <Icon name="link" size={20} strokeWidth={1.9} color={c.accent} />
              </View>
            ) : <Text style={[styles.filmLinkText, { color: c.muted }]}>Кинопоиск</Text>}
          </View>
        ) : null}
      </View>
    </>
  );

  return (
    <View>
      {!hasHead ? null : url ? (
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={`${item.title}. ${meta}. ${rating ? 'Рейтинг ' + rating + '. ' : ''}Открыть на Кинопоиске`}
          onPress={() => { setFailed(''); void Linking.openURL(url).catch(() => setFailed(url)); }}
          style={({ pressed }) => [...headStyle, { opacity: pressed ? 0.65 : 1 }]}
        >
          {head}
        </Pressable>
      ) : (
        <View style={headStyle}>{head}</View>
      )}
      {url && failed === url ? (
        <Text accessibilityLiveRegion="polite" style={[styles.filmMeta, { color: c.red }]}>Не удалось открыть Кинопоиск</Text>
      ) : null}
      {description ? (
        <View style={hasHead ? (editing ? styles.filmAboutEdit : width < 350 ? styles.filmAboutSmall : styles.filmAbout) : null}>
          <Text style={[styles.filmDescription, { color: c.text }]}>
            {long && !open ? shorten(description, editing ? 102 : 219) : description}
          </Text>
          {long ? (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: open }}
              onPress={() => setExpanded(open ? '' : description)}
              style={styles.filmMore}
            >
              <Text style={[styles.filmLinkText, { color: c.accent }]}>{open ? 'Свернуть' : 'Читать полностью'}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const useStyles = createDensityStyles(({ px, hit }) => StyleSheet.create({
  stack: { gap: px(5), marginTop: px(6) },
  item: { flexDirection: 'row', alignItems: 'center' },
  remove: { width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  row: { flex: 1, minWidth: 0, borderRadius: 8, paddingHorizontal: px(10), paddingVertical: px(6), minHeight: hit(46), flexDirection: 'row', alignItems: 'center', gap: px(8) },
  poster: { width: hit(40), height: hit(56), borderRadius: 5 },
  siteImage: { width: 72, height: 72, borderRadius: 5, backgroundColor: '#f1eee7' },
  siteTitle: { fontFamily: fonts.sans600, fontSize: 16, lineHeight: 22 },
  siteText: { fontSize: 14, lineHeight: 19 },
  info: { flex: 1, minWidth: 0 },
  outlined: { borderWidth: StyleSheet.hairlineWidth, minHeight: px(61), paddingHorizontal: px(12) },
  hostMono: { fontFamily: fonts.mono500, fontSize: 12, lineHeight: 16 },
  host: { fontFamily: fonts.sans600, fontSize: 13 },
  path: { fontFamily: fonts.sans400, fontSize: 12 },
  filmHead: { flexDirection: 'row', alignItems: 'center', gap: px(15) },
  filmNarrow: { gap: px(12) },
  filmEdit: { gap: px(10) },
  filmCaption: { paddingTop: px(3) },
  filmSourceGap: { marginTop: px(4), marginBottom: px(-6) },
  filmPoster: { width: px(92), height: px(138), borderRadius: 7 },
  filmPosterSmall: { width: px(80), height: px(120), borderRadius: 7 },
  filmPosterEdit: { width: px(48), height: px(72), borderRadius: 4 },
  filmInfo: { flex: 1, minWidth: 0, justifyContent: 'center' },
  filmTitle: { fontFamily: fonts.sans600, fontSize: 22, lineHeight: 26, letterSpacing: -0.45, marginBottom: px(5) },
  filmMeta: { fontFamily: fonts.sans500, fontSize: 14, lineHeight: 20 },
  filmSource: { minHeight: hit(44), flexDirection: 'row', flexWrap: 'wrap', alignContent: 'center', alignItems: 'center', columnGap: px(8) },
  filmRating: { borderRadius: 5, paddingVertical: px(3), paddingHorizontal: px(7) },
  filmRatingText: { fontVariant: ['tabular-nums'], fontFamily: fonts.sans600, fontSize: 14, lineHeight: 18 },
  filmLink: { flexDirection: 'row', alignItems: 'center' },
  filmLinkText: { fontFamily: fonts.sans500, fontSize: 14, lineHeight: 19 },
  filmAbout: { marginTop: px(15) },
  filmAboutSmall: { marginTop: px(12) },
  filmAboutEdit: { marginTop: px(10) },
  filmDescription: { fontFamily: fonts.sans500, fontSize: 15, lineHeight: 21, letterSpacing: -0.1, ...(Platform.OS === 'web' && { textWrap: 'pretty' }) },
  filmMore: { minHeight: 44, alignSelf: 'flex-start', justifyContent: 'center' },
}));
