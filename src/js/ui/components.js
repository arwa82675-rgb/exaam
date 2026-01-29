export const LoadingSpinner = () => `
  <div class="flex items-center justify-center py-12">
    <div class="animate-spin rounded-full h-12 w-12 border-b-2 border-emerald-600"></div>
  </div>
`;

/**
 * @param {string} title 
 * @param {string} subtitle 
 * @param {string} icon 
 */

export const EmptyState = (title = "No results found", subtitle = "Try searching for something else", icon = "fa-search") => `
  <div class="flex flex-col items-center justify-center py-12 text-center col-span-full">
    <div class="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center mb-4">
      <i class="fa-solid ${icon} text-gray-400 text-2xl"></i>
    </div>
    <p class="text-gray-500 text-lg font-medium">${title}</p>
    <p class="text-gray-400 text-sm mt-2">${subtitle}</p>
  </div>
`;