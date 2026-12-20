package pt.tiagodias.sop.audit;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.context.SecurityContextHolder;

// Use the same connection and transaction as the change. Never serialise whole requests.
public final class Activity {
    private Activity() {}

    public static void record(JdbcTemplate db,String area,String action,long ref,String detail,String before,String after) {
        var auth=SecurityContextHolder.getContext().getAuthentication();
        if (auth==null) return; // Imports and fixtures run outside a signed-in session.
        db.update("""
                INSERT INTO atividade (autor_id,area,acao,referencia,detalhe,anterior,novo)
                VALUES ((SELECT id FROM utilizador WHERE email=?),?,?,?,?,?,?)
                """,auth.getName(),area,action,ref,detail,before,after);
    }

    public static void account(JdbcTemplate db,long id,String action) {
        db.update("INSERT INTO atividade (autor_id,area,acao,referencia,detalhe) VALUES (?,'Conta',?,?,?)",
                id,action,id,"Conta #"+id);
    }
}
