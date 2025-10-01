import { apiRequest } from '@/lib/queryClient';

export interface VkContactOpenerCallbacks {
  onOpenModal: (vkUserId: number, messageText?: string) => void;
  onShowToast: (title: string, description: string, variant?: 'default' | 'destructive') => void;
}

/**
 * Shared helper для открытия VK контакта по ссылке
 * Переиспользует логику из существующей системы "Отправить КП"
 */
export async function openVkContactByLink(
  vkLink: string,
  callbacks: VkContactOpenerCallbacks,
  initialMessage?: string,
  companyName?: string,
  currentUserId?: string
) {
  try {
    console.log('🔗 Opening VK contact by link:', { vkLink, companyName });

    // Извлекаем идентификатор из VK ссылки
    const vkIdMatch = vkLink.match(/vk\.com\/([a-zA-Z0-9_]+)/);
    
    if (!vkIdMatch) {
      callbacks.onShowToast(
        "❌ Ошибка парсинга VK ссылки",
        "Не удалось извлечь ID из VK ссылки",
        "destructive"
      );
      return;
    }

    // Очищаем screen name от лишних символов, но сохраняем подчеркивания
    const vkIdentifier = vkIdMatch[1].replace(/[^\w_]/g, '');
    
    // Подготавливаем текст сообщения
    const messageText = initialMessage || 
      (companyName ? `Здравствуйте! Интересует сотрудничество с ${companyName}.` : 'Здравствуйте!');

    // Проверяем, является ли это числовым ID (например, id12345)
    const numericIdMatch = vkIdentifier.match(/^id(\d+)$/);
    
    if (numericIdMatch) {
      // Это числовой VK ID - открываем модальное окно сразу
      const vkUserId = parseInt(numericIdMatch[1], 10);
      
      callbacks.onOpenModal(vkUserId, messageText);
      
      callbacks.onShowToast(
        "💬 Открытие контакта",
        `Контакт ${companyName || 'VK ID: ' + vkUserId} готов для общения`,
      );
    } else {
      // Это screen name (например, durov) - резолвим через VK API
      console.log('🔍 Resolving VK screen name:', vkIdentifier);
      
      callbacks.onShowToast(
        "🔍 Поиск контакта",
        `Поиск контакта @${vkIdentifier}...`,
      );
      
      // Вызываем API для резолвинга screen name
      const response = await apiRequest('/api/vk/resolve', {
        method: 'POST',
        body: JSON.stringify({ 
          screenName: vkIdentifier, 
          userId: currentUserId 
        })
      });

      const result = await response.json() as { 
        ok: boolean; 
        id: number; 
        type: string; 
        screenName: string; 
        message?: string 
      };

      console.log('✅ VK resolve result:', result);
      
      if (result.ok && (result.type === 'user' || result.type === 'group' || result.type === 'page')) {
        // Успешно резолвили VK объект - открываем модальное окно
        const vkUserId = result.id;
        
        callbacks.onOpenModal(vkUserId, messageText);
        
        const objectTypeText = result.type === 'user' ? 'пользователь' : 
                              result.type === 'group' ? 'группа' : 'страница';
        callbacks.onShowToast(
          "✅ Контакт найден",
          `@${vkIdentifier} → ${objectTypeText} ID: ${vkUserId}. Готов к общению!`,
        );
        
      } else {
        // Не удалось найти контакт
        callbacks.onShowToast(
          "❌ Контакт не найден",
          `@${vkIdentifier} не найден в VK. Проверьте правильность ссылки.`,
          "destructive"
        );
      }
    }
    
  } catch (error) {
    console.error('❌ Error opening VK contact:', error);
    
    callbacks.onShowToast(
      "❌ Ошибка открытия контакта",
      "Не удалось открыть контакт. Проверьте подключение к интернету.",
      "destructive"
    );
  }
}

/**
 * Извлекает все VK ссылки из текста сообщения
 * Поддерживает различные форматы VK ссылок
 */
export function extractVkLinksFromText(text: string): string[] {
  // Расширенный паттерн для различных форматов VK ссылок
  const patterns = [
    // Стандартные ссылки: vk.com/name, vk.com/id123456
    /(?:https?:\/\/)?(?:m\.)?vk\.com\/([a-zA-Z0-9_]+)(?:\/[a-zA-Z0-9_]*)?/gi,
    // Ссылки с club/public: vk.com/club123456, vk.com/public123456  
    /(?:https?:\/\/)?(?:m\.)?vk\.com\/(club|public)(\d+)/gi,
    // Прямые ID ссылки: vk.com/id123456
    /(?:https?:\/\/)?(?:m\.)?vk\.com\/(id\d+)/gi
  ];
  
  const uniqueVkLinks: string[] = [];
  
  patterns.forEach(pattern => {
    const matches = text.match(pattern);
    if (matches) {
      matches.forEach(rawLink => {
        // Нормализуем ссылку - добавляем https:// если нет, убираем m.
        let normalizedLink = rawLink.startsWith('http') ? rawLink : `https://${rawLink}`;
        normalizedLink = normalizedLink.replace('m.vk.com', 'vk.com');
        
        // Добавляем только уникальные ссылки
        if (uniqueVkLinks.indexOf(normalizedLink) === -1) {
          uniqueVkLinks.push(normalizedLink);
        }
      });
    }
  });
  
  // Сортируем по длине (более специфичные ссылки первыми)
  return uniqueVkLinks.sort((a, b) => b.length - a.length);
}

/**
 * Находит VK ссылку, связанную с конкретной строкой магазина
 * Умный поиск в ближайшем контексте магазина
 */
export function findVkLinkForShopLine(content: string, shopLineStart: number, shopLineEnd: number): string | null {
  const lines = content.split('\n');
  const shopLineIndex = content.substring(0, shopLineStart).split('\n').length - 1;
  
  // Расширенный паттерн для bullet points  
  const bulletPattern = /^[\s]*(?:[•\-*●‣⁃▪▫◾◽▸▹►▻⭐🔥💎🏆🎯💪🌟✨🚀💫⚡]|\d+\.|\d+\))\s*/;
  
  // 1. Ищем VK ссылку на той же строке что и магазин
  const shopLine = lines[shopLineIndex];
  if (shopLine) {
    const linksInShopLine = extractVkLinksFromText(shopLine);
    if (linksInShopLine.length > 0) {
      console.log('🔗 Found VK link on same line as shop:', linksInShopLine[0]);
      return linksInShopLine[0];
    }
  }
  
  // 2. Ищем в строках ДО магазина (до 2 строк назад)
  for (let i = 1; i <= 2; i++) {
    const prevLineIndex = shopLineIndex - i;
    if (prevLineIndex >= 0) {
      const prevLine = lines[prevLineIndex];
      // Проверяем что это не bullet item магазина
      if (!bulletPattern.test(prevLine)) {
        const linksInPrevLine = extractVkLinksFromText(prevLine);
        if (linksInPrevLine.length > 0) {
          console.log('🔗 Found VK link before shop line:', linksInPrevLine[0]);
          return linksInPrevLine[0];
        }
      } else {
        break; // Достигли другого bullet item
      }
    }
  }
  
  // 3. Ищем в строках ПОСЛЕ магазина (до 3 строк после)
  for (let i = 1; i <= 3; i++) {
    const nextLineIndex = shopLineIndex + i;
    if (nextLineIndex < lines.length) {
      const nextLine = lines[nextLineIndex];
      // Проверяем что это не новый bullet item магазина
      if (!bulletPattern.test(nextLine)) {
        const linksInNextLine = extractVkLinksFromText(nextLine);
        if (linksInNextLine.length > 0) {
          console.log('🔗 Found VK link after shop line:', linksInNextLine[0]);
          return linksInNextLine[0];
        }
      } else {
        break; // Достигли следующего bullet item
      }
    }
  }
  
  // 4. Умный fallback: ищем ближайшую VK ссылку к позиции магазина
  const allLinks = extractVkLinksFromText(content);
  if (allLinks.length > 0) {
    // Если только одна ссылка - используем её
    if (allLinks.length === 1) {
      console.log('🔗 Using single VK link as fallback:', allLinks[0]);
      return allLinks[0];
    }
    
    // Если несколько ссылок - ищем ближайшую к позиции магазина
    let closestLink = null;
    let closestDistance = Infinity;
    
    allLinks.forEach(link => {
      const linkIndex = content.indexOf(link);
      if (linkIndex !== -1) {
        const distance = Math.abs(linkIndex - shopLineStart);
        if (distance < closestDistance) {
          closestDistance = distance;
          closestLink = link;
        }
      }
    });
    
    if (closestLink) {
      console.log('🔗 Using closest VK link as fallback:', closestLink);
      return closestLink;
    }
  }
  
  console.log('❌ No VK link found for shop');
  return null;
}