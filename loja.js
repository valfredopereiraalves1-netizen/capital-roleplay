(() => {
  const config = window.CAPITAL_CONFIG || {};
  const feedback = document.getElementById("storeFeedback");
  const loginButton = document.getElementById("discordLogin");
  const logoutButton = document.getElementById("discordLogout");
  const robloxButton = document.getElementById("robloxConnect");
  const name = document.getElementById("accountName");
  const status = document.getElementById("accountStatus");
  const avatar = document.getElementById("accountAvatar");
  const productGrid = document.getElementById("productGrid");
  if (!window.supabase || !config.supabaseUrl || !config.supabaseAnonKey) {
    feedback.textContent = "O login está temporariamente indisponível. Tente novamente mais tarde.";
    loginButton.disabled = true;
    return;
  }
  const db = window.supabase.createClient(config.supabaseUrl, config.supabaseAnonKey);
  const redirectTo = "https://valfredopereiraalves1-netizen.github.io/capital-roleplay/loja.html";
  let currentSession = null;

  const params = new URLSearchParams(window.location.search);
  const robloxResult = params.get("roblox");
  if (robloxResult) {
    const messages = {
      connected: "Conta Roblox conectada e cargo Verificado solicitado ao bot.",\n      connected_role_pending: "Conta Roblox conectada. Falta configurar o webhook do bot para entregar o cargo Verificado.",
      expired: "A solicitação expirou. Tente conectar novamente.",
      cancelled: "A conexão Roblox foi cancelada.",
      token_error: "O Roblox não concluiu a autorização. Tente novamente.",
      profile_error: "Não foi possível confirmar o perfil Roblox.",
      already_linked: "Esta conta Roblox ou Discord já está vinculada a outra conta.",
      configuration_error: "A integração Roblox ainda precisa de configuração no servidor."
    };
    feedback.textContent = messages[robloxResult] || "Não foi possível concluir a conexão Roblox.";
    params.delete("roblox");
    const cleanUrl = window.location.pathname + (params.toString() ? "?" + params.toString() : "") + window.location.hash;
    window.history.replaceState({}, document.title, cleanUrl);
  }

  async function refreshAccount() {
    const { data: { session }, error } = await db.auth.getSession();
    currentSession = session || null;
    if (error) feedback.textContent = "Não foi possível verificar sua sessão. Atualize a página.";
    const user = session?.user;
    if (!user) {
      name.textContent = "Você ainda não entrou";
      status.textContent = "Entre com Discord para continuar.";
      avatar.hidden = true;
      loginButton.hidden = false;
      logoutButton.hidden = true;
      robloxButton.hidden = true;
      return;
    }
    const identity = (user.identities || []).find(item => item.provider === "discord");
    const profile = identity?.identity_data || user.user_metadata || {};
    name.textContent = profile.global_name || profile.full_name || profile.name || profile.username || "Conta conectada";
    if (profile.avatar_url || profile.picture) {
      avatar.src = profile.avatar_url || profile.picture;
      avatar.hidden = false;
    }
    loginButton.hidden = true;
    logoutButton.hidden = false;
    robloxButton.hidden = false;

    const { data: link, error: linkError } = await db.from("roblox_links")
      .select("roblox_username,roblox_display_name,roblox_avatar_url")
      .eq("user_id", user.id)
      .maybeSingle();
    if (linkError) {
      status.textContent = "Discord conectado · não foi possível consultar o vínculo Roblox.";
      robloxButton.textContent = "Tentar verificar Roblox";
      robloxButton.disabled = false;
    } else if (link) {
      status.textContent = "Discord conectado · Roblox: " + link.roblox_username;
      robloxButton.textContent = "Roblox conectado";
      robloxButton.disabled = true;
      if (link.roblox_avatar_url) {
        avatar.src = link.roblox_avatar_url;
        avatar.hidden = false;
      }
    } else {
      status.textContent = "Discord conectado · Roblox ainda não conectado.";
      robloxButton.textContent = "Conectar conta Roblox";
      robloxButton.disabled = false;
    }
  }

  loginButton.addEventListener("click", async () => {
    loginButton.disabled = true;
    feedback.textContent = "Abrindo a autenticação segura do Discord…";
    const { error } = await db.auth.signInWithOAuth({
      provider: "discord",
      options: { redirectTo, scopes: "identify" }
    });
    if (error) {
      feedback.textContent = "Não foi possível iniciar o login. Verifique a configuração do Discord e tente novamente.";
      loginButton.disabled = false;
    }
  });

  robloxButton.addEventListener("click", async () => {
    if (!currentSession) {
      feedback.textContent = "Entre com Discord antes de conectar sua conta Roblox.";
      return;
    }
    robloxButton.disabled = true;
    feedback.textContent = "Preparando a conexão segura com o Roblox…";
    try {
      const response = await fetch(config.supabaseUrl + "/functions/v1/roblox-link", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "apikey": config.supabaseAnonKey,
          "Authorization": "Bearer " + currentSession.access_token
        },
        body: JSON.stringify({ action: "start" }),
        cache: "no-store"
      });
      const result = await response.json();
      if (!response.ok || !result.authorization_url) {
        throw new Error(result.error || "Não foi possível iniciar a conexão.");
      }
      window.location.assign(result.authorization_url);
    } catch (error) {
      console.error("Falha ao iniciar conexão Roblox:", error);
      feedback.textContent = error.message || "Não foi possível iniciar a conexão Roblox.";
      robloxButton.disabled = false;
    }
  });

  logoutButton.addEventListener("click", async () => {
    logoutButton.disabled = true;
    const { error } = await db.auth.signOut();
    feedback.textContent = error ? "Não foi possível sair da conta." : "Você saiu da sua conta Discord.";
    logoutButton.disabled = false;
    await refreshAccount();
  });

  const products = Array.isArray(window.CAPITAL_PRODUCTS) ? window.CAPITAL_PRODUCTS : [];
  function renderProducts() {
    productGrid.replaceChildren();
    products.forEach(product => {
      const card = document.createElement("article");
      card.className = "store-card";
      const category = document.createElement("span");
      category.className = "store-category";
      category.textContent = product.category || "Metrópole Roleplay";
      const title = document.createElement("h2");
      title.textContent = product.name || "Produto";
      const description = document.createElement("p");
      description.textContent = product.description || "Consulte os detalhes com a equipe.";
      const price = document.createElement("strong");
      price.className = "store-price";
      price.textContent = product.price || "Valor a confirmar";
      const buy = document.createElement("button");
      buy.className = "store-button";
      buy.type = "button";
      buy.textContent = "Ver produtos para comprar";
      buy.addEventListener("click", async () => {
        const { data: { session }, error: sessionError } = await db.auth.getSession();
        if (sessionError || !session) {
          feedback.textContent = "Entre com sua conta Discord antes de iniciar uma compra.";
          return;
        }
        buy.disabled = true;
        feedback.textContent = "Enviando sua solicitação e preparando o ticket privado…";
        try {
          const { data, error } = await db.functions.invoke("open-purchase-ticket", {
            body: {
              productName: product.name,
              category: product.category || "Metrópole Roleplay",
              price: product.price || "A confirmar"
            }
          });
          if (error) throw error;
          feedback.textContent = data?.message || "Solicitação enviada. O ticket será criado no Discord em instantes.";
        } catch (error) {
          console.error("Falha ao abrir ticket de compra:", error);
          feedback.textContent = "Não foi possível abrir o ticket agora. A integração do Discord precisa estar configurada; tente novamente mais tarde.";
        } finally {
          buy.disabled = false;
        }
      });
      card.append(category, title, description, price, buy);
      productGrid.append(card);
    });
    if (!products.length) {
      const empty = document.createElement("p");
      empty.className = "store-feedback";
      empty.textContent = "Nenhuma oferta cadastrada no momento.";
      productGrid.append(empty);
    }
  }
  renderProducts();
  db.auth.onAuthStateChange(() => refreshAccount());
  refreshAccount();
})();